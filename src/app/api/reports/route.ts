import { NextResponse } from "next/server";
import { eq, desc, and, ne, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherCohorts } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentActiveStudentIds } from "@/lib/server/parent-scope";
import { computeGradeFromBoundaries } from "@/lib/grade-boundaries";
import { fetchPaperGradeBoundaries } from "@/lib/server/grade-boundaries";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");
    const studentFilter = searchParams.get("student");

    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        userId = payload.sub;
        userRole = payload.role || "teacher";
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "Authentication required.", reports: [] }, { status: 401 });
    }

    let parentStudentIds: string[] | null = null;
    if (userId && userRole === "parent") {
      parentStudentIds = await getParentActiveStudentIds(userId);
      if (parentStudentIds.length === 0) {
        return NextResponse.json({ reports: [] });
      }
    }

    const rows = await withDbRetry(async () => {
      const conditions = [ne(studentSubmissions.submission_status, "PENDING_GRADING")];

      if (userId) {
        if (userRole === "student") {
          conditions.push(eq(studentSubmissions.user_id, userId));
        } else if (userRole === "parent" && parentStudentIds) {
          conditions.push(inArray(studentSubmissions.user_id, parentStudentIds));
        } else {
          conditions.push(eq(assignments.teacher_id, userId));
        }
      }
      if (cohortId) {
        conditions.push(eq(assignments.cohort_id, cohortId));
      }
      if (studentFilter && studentFilter !== "ALL") {
        conditions.push(eq(studentSubmissions.student_name, studentFilter));
      }

      return await db
        .select({
          id: studentSubmissions.id,
          paper_id: studentSubmissions.paper_id,
          assignment_id: studentSubmissions.assignment_id,
          student_name: studentSubmissions.student_name,
          candidate_number: studentSubmissions.candidate_number,
          total_marks_awarded: studentSubmissions.total_marks_awarded,
          total_marks_available: studentSubmissions.total_marks_available,
          percentage: studentSubmissions.percentage,
          grade: studentSubmissions.grade,
          report_data: studentSubmissions.report_data,
          teacher_feedback: studentSubmissions.teacher_feedback,
          teacher_score_override: studentSubmissions.teacher_score_override,
          submission_status: studentSubmissions.submission_status,
          created_at: studentSubmissions.created_at,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          assignment_code: assignments.access_code,
          subject_code: assignments.subject_code,
          cohort_id: assignments.cohort_id,
          cohort_name: teacherCohorts.name,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .where(and(...conditions))
        .orderBy(desc(studentSubmissions.created_at));
    });

    // Hide unreviewed (AI_GRADED) and INCOMPLETE reports from students & parents until teacher approves
    const visibleRows =
      userRole === "student" || userRole === "parent"
        ? rows.filter((r: any) => {
            if (r.submission_status !== "REVIEWED") return false;
            const g = String(r.grade || "").trim().toUpperCase();
            const rd = r.report_data && typeof r.report_data === "object" ? (r.report_data as any) : null;
            return g !== "INCOMPLETE" && !rd?.is_incomplete;
          })
        : rows;

    return NextResponse.json({ reports: visibleRows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load reports.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function gradeFromPct(pctNum: number): string {
  return pctNum >= 90
    ? "A*"
    : pctNum >= 80
    ? "A"
    : pctNum >= 70
    ? "B"
    : pctNum >= 60
    ? "C"
    : pctNum >= 50
    ? "D"
    : "U";
}

export async function PATCH(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.role) userRole = payload.role;
    }

    if (userRole === "student") {
      return NextResponse.json({ error: "Students cannot approve reports." }, { status: 403 });
    }

    const body = await request.json();

    // Bulk approve all unreviewed reports
    if (body.action === "bulk_approve") {
      const ids: string[] = Array.isArray(body.ids)
        ? body.ids.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0)
        : [];

      if (ids.length === 0) {
        return NextResponse.json({ error: "No report IDs provided." }, { status: 400 });
      }

      const rows = await withDbRetry(async () => {
        return await db
          .select()
          .from(studentSubmissions)
          .where(inArray(studentSubmissions.id, ids));
      });

      let updatedCount = 0;
      for (const sub of rows) {
        const effectiveAwarded =
          sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
            ? sub.teacher_score_override
            : sub.total_marks_awarded;
        const totalAvail = Math.max(1, sub.total_marks_available || 75);
        const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
        const computedGrade =
          !sub.grade || sub.grade === "—" || sub.grade === "PENDING"
            ? gradeFromPct(pctNum)
            : sub.grade;

        await withDbRetry(async () => {
          await db
            .update(studentSubmissions)
            .set({
              submission_status: "REVIEWED",
              percentage: `${pctNum}%`,
              grade: computedGrade,
            })
            .where(eq(studentSubmissions.id, sub.id));
        });
        updatedCount++;
      }

      return NextResponse.json({ success: true, updated_count: updatedCount });
    }

    // Single report review & score override (supports per-question/part report_data edits)
    const { id, teacher_score_override, teacher_feedback, submission_status, report_data } = body;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Submission id is required." }, { status: 400 });
    }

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
      teacher_score_override !== undefined &&
      teacher_score_override !== null &&
      teacher_score_override !== ""
        ? Number(teacher_score_override)
        : report_data
        ? null
        : sub.teacher_score_override;

    const effectiveOverride =
      rawOverride !== null && rawOverride !== undefined && rawOverride !== nextAwarded
        ? rawOverride
        : null;

    const effectiveAwarded =
      effectiveOverride !== null && effectiveOverride !== undefined
        ? effectiveOverride
        : nextAwarded;

    const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
    const paperBoundaries = await fetchPaperGradeBoundaries(sub.paper_id);
    const gradeInfo = computeGradeFromBoundaries(effectiveAwarded, totalAvail, paperBoundaries);
    const newGrade = paperBoundaries ? gradeInfo.grade : gradeFromPct(pctNum);
    const nextFeedback =
      teacher_feedback !== undefined ? teacher_feedback : sub.teacher_feedback;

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
    const message = err instanceof Error ? err.message : "Failed to save review.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
