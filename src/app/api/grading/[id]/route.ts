import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions } from "@/lib/db/schema";
import { computeGradeFromBoundaries } from "@/lib/grade-boundaries";
import { fetchPaperGradeBoundaries, fetchGradingScaleByAssignmentId } from "@/lib/server/grade-boundaries";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const { teacher_score_override, teacher_feedback, submission_status, report_data } = body;

    const existing = await withDbRetry(async () => {
      return await db
        .select()
        .from(studentSubmissions)
        .where(eq(studentSubmissions.id, id))
        .limit(1);
    });

    if (existing.length === 0) {
      return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    }

    const sub = existing[0];
    const totalAvail = Math.max(1, sub.total_marks_available || 75);

    let nextReportData =
      report_data && typeof report_data === "object"
        ? { ...(report_data as Record<string, any>) }
        : sub.report_data && typeof sub.report_data === "object"
        ? { ...(sub.report_data as Record<string, any>) }
        : {};

    let nextAwarded = sub.total_marks_awarded;
    if (report_data && typeof report_data === "object" && Array.isArray(nextReportData.questions)) {
      let sum = 0;
      for (const q of nextReportData.questions) {
        if (q.paper_info !== undefined || q.matched !== undefined) {
          const g = q.grading || {};
          if (Array.isArray(g.parts_grading) && g.parts_grading.length > 0) {
            g.student_marks_awarded = g.parts_grading.reduce(
              (acc: number, pt: any) => acc + Number(pt.marks_awarded ?? 0),
              0
            );
          }
          sum += Number(g.student_marks_awarded ?? 0);
        } else {
          if (Array.isArray(q.parts) && q.parts.length > 0) {
            q.marks_awarded = q.parts.reduce(
              (acc: number, pt: any) => acc + Number(pt.marks_awarded ?? 0),
              0
            );
          }
          sum += Number(q.marks_awarded ?? 0);
        }
      }
      nextAwarded = Math.max(0, Math.min(totalAvail, sum));
    }

    const rawOverride =
      teacher_score_override !== undefined && teacher_score_override !== null && teacher_score_override !== ""
        ? Number(teacher_score_override)
        : report_data
        ? null
        : sub.teacher_score_override;

    const effectiveOverride =
      rawOverride !== null && rawOverride !== undefined && rawOverride !== nextAwarded
        ? rawOverride
        : null;

    const effectiveAwarded =
      effectiveOverride !== null && effectiveOverride !== undefined ? effectiveOverride : nextAwarded;
    const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
    const [paperBoundaries, gradingScale] = await Promise.all([
      fetchPaperGradeBoundaries(sub.paper_id),
      fetchGradingScaleByAssignmentId(sub.assignment_id),
    ]);
    const gradeInfo = computeGradeFromBoundaries(effectiveAwarded, totalAvail, paperBoundaries, gradingScale);
    const newGrade = gradeInfo.grade;
    const nextFeedback = teacher_feedback !== undefined ? teacher_feedback : sub.teacher_feedback;

    nextReportData = {
      ...nextReportData,
      total_marks_awarded: effectiveAwarded,
      total_marks_available: totalAvail,
      percentage: `${pctNum}%`,
      grade: newGrade,
      grade_title: gradeInfo.grade_title,
      badge_color: gradeInfo.badge_color,
      grade_boundaries_used: gradeInfo.used_boundaries,
      teacher_feedback: nextFeedback ?? nextReportData.teacher_feedback,
    };

    const updated = await withDbRetry(async () => {
      return await db
        .update(studentSubmissions)
        .set({
          total_marks_awarded: nextAwarded,
          teacher_score_override: effectiveOverride,
          teacher_feedback: nextFeedback,
          submission_status: submission_status || "REVIEWED",
          percentage: `${pctNum}%`,
          grade: newGrade,
          report_data: nextReportData,
        })
        .where(eq(studentSubmissions.id, id))
        .returning();
    });

    return NextResponse.json({ submission: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update submission review.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
