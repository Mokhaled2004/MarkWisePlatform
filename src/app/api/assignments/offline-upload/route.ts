import { NextResponse } from "next/server";
import crypto from "node:crypto";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { saveCohortSubmissionFile, getMimeType } from "@/lib/server/storage";
import { resolveCohortSlugById } from "@/lib/server/cohort-paths";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const payload = token ? verifyToken(token) : null;

    if (payload && payload.role !== "teacher" && payload.role !== "admin") {
      return NextResponse.json(
        { error: "Only teachers or assistants can upload offline exam scans." },
        { status: 403 }
      );
    }

    const form = await request.formData();
    const assignmentId = String(form.get("assignment_id") || "").trim();
    const accessCode = String(form.get("access_code") || "").trim().toUpperCase();
    const studentId = String(form.get("student_id") || "").trim() || null;
    const studentName = String(form.get("student_name") || "").trim();
    const candidateNumber = String(form.get("candidate_number") || "").trim() || null;
    const file = form.get("file");

    if ((!assignmentId && !accessCode) || !studentName || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Assignment, student name, and scanned PDF/image file are required." },
        { status: 400 }
      );
    }

    const asgRows = await withDbRetry(async () => {
      if (assignmentId) {
        return await db
          .select()
          .from(assignments)
          .where(eq(assignments.id, assignmentId))
          .limit(1);
      }
      return await db
        .select()
        .from(assignments)
        .where(sql`UPPER(TRIM(${assignments.access_code})) = ${accessCode}`)
        .limit(1);
    });

    if (asgRows.length === 0) {
      return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    }
    const asg = asgRows[0];

    const subId = `sub_${crypto.randomUUID()}`;
    const ext = path.extname(file.name || "") || ".pdf";
    const safeSlug = studentName.replace(/[^a-zA-Z0-9_-]/g, "_");
    const bytes = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || getMimeType(file.name || "scan.pdf");

    const cohortSlug = await resolveCohortSlugById(asg.cohort_id);
    const filePath = await saveCohortSubmissionFile({
      cohortSlug,
      type: asg.type,
      assignmentId: asg.id,
      assignmentTitle: asg.title,
      filename: `${safeSlug}_${Date.now()}${ext}`,
      bytes,
      contentType,
    });

    const inserted = await withDbRetry(async () => {
      return await db
        .insert(studentSubmissions)
        .values({
          id: subId,
          paper_id: asg.paper_id || null,
          assignment_id: asg.id,
          user_id: studentId,
          student_name: studentName,
          candidate_number: candidateNumber,
          total_marks_awarded: 0,
          total_marks_available: asg.total_marks || 75,
          percentage: "0%",
          grade: "—",
          report_data: {},
          file_path: filePath,
          submission_status: "PENDING_GRADING",
          is_late: false,
          created_at: new Date(),
        })
        .returning();
    });

    return NextResponse.json({ submission: inserted[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Offline upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
