import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions } from "@/lib/db/schema";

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
        .select()
        .from(studentSubmissions)
        .where(eq(studentSubmissions.id, submissionId))
        .limit(1)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const sub = rows[0];
    if (sub.submission_status === "PENDING_GRADING") {
      return NextResponse.json({ ok: true, status: "PENDING_GRADING" });
    }
    if (sub.submission_status !== "BATCH_PENDING" && sub.submission_status !== "DEFERRED_GRADING") {
      return NextResponse.json(
        { error: "Only submissions currently in the batch or auto-resume queue can be cancelled." },
        { status: 400 }
      );
    }

    const rd = (sub.report_data || {}) as Record<string, unknown>;
    const batchJobId =
      (typeof rd.batch_job_id === "string" && rd.batch_job_id) ||
      (typeof rd.deferred_job_id === "string" && rd.deferred_job_id) ||
      "";

    if (batchJobId) {
      await fetch(
        `${PYTHON_BACKEND_URL}/api/corrections/jobs/${encodeURIComponent(batchJobId)}/cancel`,
        { method: "POST" }
      ).catch(() => null);
    }

    await withDbRetry(() =>
      db
        .update(studentSubmissions)
        .set({
          submission_status: "PENDING_GRADING",
          report_data: {},
        })
        .where(eq(studentSubmissions.id, sub.id))
    );

    return NextResponse.json({ ok: true, status: "PENDING_GRADING" });
  } catch (err) {
    console.error("POST /api/grading/batch-cancel error:", err);
    return NextResponse.json({ error: "Failed to cancel batch grading" }, { status: 500 });
  }
}
