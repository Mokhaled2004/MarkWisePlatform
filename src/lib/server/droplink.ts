import { NextResponse } from "next/server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { and, eq, like, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { deleteSubmissionFile, saveCohortSubmissionFile } from "@/lib/server/storage";
import { resolveCohortSlugById } from "@/lib/server/cohort-paths";
import {
  assignments,
  mistakeResolutions,
  notifications,
  studentSubmissions,
  teacherCohorts,
  teacherStudentLinks,
  users,
} from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export interface DropLinkAuth {
  userId: string;
  role: string;
}

export function verifyDropLinkAuth(request: Request): DropLinkAuth | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.replace("Bearer ", "").trim();
  const payload = verifyToken(token);
  if (!payload?.sub) {
    return null;
  }
  return {
    userId: payload.sub,
    role: payload.role || "student",
  };
}

export async function isStudentEnrolledInCohort(cohortId: string | null, studentId: string): Promise<boolean> {
  if (!cohortId) return false;
  const rows = await withDbRetry(async () => {
    return await db
      .select({ id: teacherStudentLinks.id })
      .from(teacherStudentLinks)
      .where(
        and(
          eq(teacherStudentLinks.cohort_id, cohortId),
          eq(teacherStudentLinks.student_id, studentId)
        )
      )
      .limit(1);
  });
  return rows.length > 0;
}

export async function findAssignmentByCode(cleanCode: string) {
  const rows = await withDbRetry(async () => {
    return await db
      .select({
        asg: assignments,
        cohortName: teacherCohorts.name,
      })
      .from(assignments)
      .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
      .where(sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`)
      .limit(1);
  });

  if (rows.length > 0) return rows[0];

  const fallbackRows = await withDbRetry(async () => {
    return await db
      .select({
        asg: assignments,
        cohortName: teacherCohorts.name,
      })
      .from(assignments)
      .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
      .where(eq(assignments.access_code, cleanCode))
      .limit(1);
  });

  return fallbackRows[0] || null;
}

export async function handleDropLinkSubmit(request: Request, cleanCode: string) {
  const auth = verifyDropLinkAuth(request);
  if (!auth) {
    return NextResponse.json(
      { error: "Authentication required. Please sign in with your student account to submit." },
      { status: 401 }
    );
  }

  if (!cleanCode) {
    return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
  }

  const found = await findAssignmentByCode(cleanCode);
  if (!found) {
    return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
  }

  const { asg } = found;
  const cohortName = found.cohortName || "General_Cohort";

  if (!asg.is_active) {
    return NextResponse.json(
      { error: "This assignment is closed and no longer accepting submissions." },
      { status: 403 }
    );
  }

  const now = new Date();
  const isLate = now > new Date(asg.deadline);
  if (isLate && !asg.allow_late) {
    return NextResponse.json(
      { error: "The deadline for this assignment has passed, and late submissions are disabled." },
      { status: 403 }
    );
  }

  // Verify user exists in DB and get authoritative identity
  const userRows = await withDbRetry(async () => {
    return await db
      .select({
        id: users.id,
        full_name: users.full_name,
        role: users.role,
        candidate_number: users.candidate_number,
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1);
  });

  const user = userRows[0];
  if (!user) {
    return NextResponse.json({ error: "Student account not found." }, { status: 401 });
  }

  // Strictly enforce cohort enrollment for students
  if (user.role === "student") {
    const enrolled = await isStudentEnrolledInCohort(asg.cohort_id, user.id);
    if (!enrolled) {
      return NextResponse.json(
        { error: "You are not enrolled in this cohort and cannot submit to this link." },
        { status: 403 }
      );
    }
  }

  // Check for an existing submission by the same student for this assignment
  const existingSub = await withDbRetry(async () => {
    return await db
      .select({
        id: studentSubmissions.id,
        file_path: studentSubmissions.file_path,
        report_data: studentSubmissions.report_data,
      })
      .from(studentSubmissions)
      .where(
        and(
          eq(studentSubmissions.assignment_id, asg.id),
          eq(studentSubmissions.user_id, user.id)
        )
      )
      .limit(1);
  });

  const existing = existingSub[0] || null;
  if (existing && isLate) {
    return NextResponse.json(
      { error: "The due date has passed, so your existing submission can no longer be replaced." },
      { status: 403 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "Please upload your scanned homework or PDF file." }, { status: 400 });
  }

  const studentName = user.full_name.trim();
  const candidateNumber =
    user.candidate_number || `ST-${user.id.replace("usr_", "").slice(0, 5).toUpperCase()}`;

  // Save file to cohort-first storage: cohorts/<Cohort__Teacher_Id>/submissions/<category>/<AssignmentId__Title>/<file>
  const safeStudentSlug = studentName.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
  const timestamp = Date.now();
  const originalExt = path.extname(file.name) || ".pdf";
  const filename = `${safeStudentSlug}_${timestamp}${originalExt}`;

  const cohortSlug = await resolveCohortSlugById(asg.cohort_id);
  const bytes = Buffer.from(await file.arrayBuffer());
  const relativeFilePath = await saveCohortSubmissionFile({
    cohortSlug,
    type: asg.type,
    assignmentId: asg.id,
    assignmentTitle: asg.title,
    filename,
    bytes,
    contentType: file.type || "application/pdf",
  });

  // If replacing an existing submission before the deadline, clean up old file, old grade/report, and mistake resolutions
  if (existing) {
    await deleteSubmissionFile(existing.file_path).catch((err) =>
      console.warn("[Replace Submission] Old file cleanup warning:", err)
    );

    if (existing.report_data && typeof existing.report_data === "object") {
      const rd = existing.report_data as Record<string, unknown>;
      for (const key of ["report_pdf_path", "annotated_pdf_path", "annotated_pdf_key", "pdf_path"]) {
        if (typeof rd[key] === "string" && rd[key]) {
          await deleteSubmissionFile(rd[key] as string).catch(() => {});
        }
      }
    }

    await withDbRetry(async () => {
      await db
        .delete(mistakeResolutions)
        .where(like(mistakeResolutions.mistake_id, `${existing.id}_%`));
    }).catch(() => {});

    const updated = await withDbRetry(async () => {
      return await db
        .update(studentSubmissions)
        .set({
          file_path: relativeFilePath,
          total_marks_available: asg.total_marks || 75,
          total_marks_awarded: 0,
          percentage: "0%",
          grade: "PENDING",
          report_data: {},
          teacher_feedback: null,
          teacher_score_override: null,
          submission_status: "PENDING_GRADING",
          is_late: false,
          created_at: now,
        })
        .where(eq(studentSubmissions.id, existing.id))
        .returning();
    });

    if (asg.teacher_id) {
      await withDbRetry(async () => {
        await db.insert(notifications).values({
          id: `notif_${crypto.randomUUID()}`,
          user_id: asg.teacher_id,
          title: "Submission Replaced",
          message: `${studentName} replaced their submission for "${asg.title}" (${cohortName}). Re-queued for grading.`,
          type: "info",
          link: "/dashboard/grading",
          is_read: false,
          created_at: now,
        });
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      replaced: true,
      submission: updated[0],
      message: "Previous submission and old report removed. New PDF queued for grading.",
    });
  }

  const subId = `sub_${crypto.randomUUID()}`;
  const inserted = await withDbRetry(async () => {
    return await db
      .insert(studentSubmissions)
      .values({
        id: subId,
        assignment_id: asg.id,
        paper_id: asg.paper_id || null,
        user_id: user.id,
        student_name: studentName,
        candidate_number: candidateNumber,
        total_marks_available: asg.total_marks || 75,
        total_marks_awarded: 0,
        percentage: "0%",
        grade: "PENDING",
        report_data: {},
        file_path: relativeFilePath,
        submission_status: "PENDING_GRADING",
        is_late: isLate,
        created_at: now,
      })
      .returning();
  });

  if (asg.teacher_id) {
    await withDbRetry(async () => {
      await db.insert(notifications).values({
        id: `notif_${crypto.randomUUID()}`,
        user_id: asg.teacher_id,
        title: "New Homework Submission",
        message: `${studentName} submitted paper for "${asg.title}"`,
        type: "info",
        link: "/dashboard/assignments",
        is_read: false,
        created_at: new Date(),
      });
    }).catch((e) => console.warn("Failed to create submission notification:", e));
  }

  return NextResponse.json({
    success: true,
    message: "Homework submitted successfully! Ready for evaluation.",
    submission: {
      id: inserted[0].id,
      student_name: inserted[0].student_name,
      candidate_number: inserted[0].candidate_number,
      is_late: isLate,
      submitted_at: inserted[0].created_at,
      filename: file.name,
    },
  });
}
