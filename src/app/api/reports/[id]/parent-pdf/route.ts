import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { buildParentReportPdfBytes } from "@/lib/server/diagnostic-pdf";
import { buildPdfFileName } from "@/lib/pdf-filename";
import { authorizeSubmissionById } from "@/lib/server/submission-auth";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const access = await authorizeSubmissionById(request, id);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    const rows = await withDbRetry(async () => {
      return await db
        .select({
          sub: studentSubmissions,
          asgTitle: assignments.title,
          asgSubject: assignments.subject_code,
        })
        .from(studentSubmissions)
        .leftJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(eq(studentSubmissions.id, id))
        .limit(1);
    });

    if (rows.length === 0) {
      return NextResponse.json(
        { error: `Report ${id} not found for Parent PDF export.` },
        { status: 404 }
      );
    }

    const { sub, asgTitle, asgSubject } = rows[0];
    const rd =
      sub.report_data && typeof sub.report_data === "object"
        ? (sub.report_data as Record<string, any>)
        : {};

    const awarded =
      sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
        ? sub.teacher_score_override
        : sub.total_marks_awarded;

    const mergedReport: Record<string, any> = {
      ...rd,
      student_name: rd.student_name || sub.student_name,
      candidate_number: rd.candidate_number || sub.candidate_number,
      paper_title: rd.paper_title || asgTitle || "Examination Paper",
      paper_code: rd.paper_code || asgSubject || "WST01",
      total_marks_awarded: awarded,
      total_marks_available: sub.total_marks_available || rd.total_marks_available || 75,
      percentage: rd.percentage || sub.percentage,
      grade: rd.grade || sub.grade,
      submission_time:
        rd.submission_time ||
        (sub.created_at
          ? new Date(sub.created_at).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })
          : "N/A"),
    };

    const pdfBytes = await buildParentReportPdfBytes(mergedReport, sub.teacher_feedback);
    const fileName = buildPdfFileName(
      mergedReport.student_name,
      mergedReport.paper_title || asgTitle,
      "Parent_Report"
    );

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Parent PDF export failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
