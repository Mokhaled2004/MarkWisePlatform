import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions } from "@/lib/db/schema";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const { teacher_score_override, teacher_feedback, submission_status } = body;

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
    const overrideNum =
      teacher_score_override !== undefined && teacher_score_override !== null && teacher_score_override !== ""
        ? Number(teacher_score_override)
        : sub.teacher_score_override;

    const effectiveAwarded = overrideNum !== null && overrideNum !== undefined ? overrideNum : sub.total_marks_awarded;
    const totalAvail = Math.max(1, sub.total_marks_available || 75);
    const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
    const newGrade =
      pctNum >= 90 ? "A*" : pctNum >= 80 ? "A" : pctNum >= 70 ? "B" : pctNum >= 60 ? "C" : pctNum >= 50 ? "D" : "U";

    const updated = await withDbRetry(async () => {
      return await db
        .update(studentSubmissions)
        .set({
          teacher_score_override: overrideNum,
          teacher_feedback: teacher_feedback !== undefined ? teacher_feedback : sub.teacher_feedback,
          submission_status: submission_status || "REVIEWED",
          percentage: `${pctNum}%`,
          grade: newGrade,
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
