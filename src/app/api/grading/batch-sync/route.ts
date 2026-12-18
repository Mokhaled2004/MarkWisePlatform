import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { sendUserNotification } from "@/lib/server/push";
import { computeGradeFromBoundaries } from "@/lib/grade-boundaries";
import { fetchPaperGradeBoundaries, fetchCohortGradingScale } from "@/lib/server/grade-boundaries";

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || "http://127.0.0.1:8000";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const submissionId = typeof body.submission_id === "string" ? body.submission_id : "";
    if (!submissionId) {
      return NextResponse.json({ error: "submission_id is required" }, { status: 400 });
    }

    const rows = await withDbRetry(() =>
      db
        .select({ sub: studentSubmissions, asg: assignments })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(eq(studentSubmissions.id, submissionId))
        .limit(1)
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const { sub, asg } = rows[0];
    const rd = (sub.report_data || {}) as Record<string, unknown>;
    const batchJobId =
      (typeof rd.batch_job_id === "string" && rd.batch_job_id) ||
      (typeof rd.deferred_job_id === "string" && rd.deferred_job_id) ||
      "";
    if (!batchJobId) {
      return NextResponse.json({ status: sub.submission_status, updated: false });
    }

    const pollRes = await fetch(
      `${PYTHON_BACKEND_URL}/api/corrections/jobs/${encodeURIComponent(batchJobId)}?refresh=true`,
      { cache: "no-store" }
    );
    if (!pollRes.ok) {
      return NextResponse.json({
        status: "unavailable",
        updated: false,
        error: "Could not reach grading engine to check batch status.",
      });
    }

    const job = (await pollRes.json()) as {
      status?: string;
      report?: Record<string, unknown>;
      error?: string;
      completed_questions?: number;
      defer_count?: number;
    };

    if (job.status === "completed" && job.report) {
      const rep = job.report;
      const awarded = Number(rep.total_marks_awarded || 0);
      const available = Number(rep.total_marks_available || 0);
      const pctNum = available > 0 ? Math.round((awarded / available) * 100) : 0;
      const [boundaries, gradingScale] = await Promise.all([
        asg.paper_id ? fetchPaperGradeBoundaries(asg.paper_id) : Promise.resolve(null),
        fetchCohortGradingScale(asg.cohort_id),
      ]);
      const gradeRes = boundaries || gradingScale === "9-1"
        ? computeGradeFromBoundaries(awarded, available, boundaries, gradingScale)
        : null;
      const grade = gradeRes?.grade || String(rep.grade || "U");

      await withDbRetry(() =>
        db
          .update(studentSubmissions)
          .set({
            total_marks_awarded: awarded,
            total_marks_available: available,
            percentage: `${pctNum}%`,
            grade,
            submission_status: "AI_GRADED",
            report_data: rep,
          })
          .where(eq(studentSubmissions.id, sub.id))
      );

      if (asg.teacher_id) {
        await sendUserNotification({
          userId: asg.teacher_id,
          title: "Grading Complete",
          message: `${sub.student_name}'s ${asg.title} paper is graded (${awarded}/${available} · ${grade}).`,
          type: "GRADING_COMPLETE",
          link: "/dashboard/grading",
        });
      }

      return NextResponse.json({ status: "completed", updated: true });
    }

    if (job.status === "failed") {
      await withDbRetry(() =>
        db
          .update(studentSubmissions)
          .set({
            submission_status: "PENDING_GRADING",
            report_data: { batch_error: job.error || "Batch grading failed" },
          })
          .where(eq(studentSubmissions.id, sub.id))
      );
      return NextResponse.json({ status: "failed", updated: true, error: job.error });
    }

    if (job.status === "cancelled") {
      await withDbRetry(() =>
        db
          .update(studentSubmissions)
          .set({
            submission_status: "PENDING_GRADING",
            report_data: {},
          })
          .where(eq(studentSubmissions.id, sub.id))
      );
      return NextResponse.json({ status: "cancelled", updated: true });
    }

    return NextResponse.json({
      status: job.status || "batch_submitted",
      updated: false,
      completed_questions: job.completed_questions ?? 0,
      defer_count: job.defer_count ?? 0,
      estimated_eta: "Within 24 hours",
    });
  } catch (err) {
    console.error("POST /api/grading/batch-sync error:", err);
    return NextResponse.json({ error: "Failed to check batch status" }, { status: 500 });
  }
}
