import { NextResponse } from "next/server";
import { eq, desc, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherCohorts } from "@/lib/db/schema";
import { getBearerAuth } from "@/lib/server/submission-auth";

export async function GET(request: Request) {
  try {
    const auth = getBearerAuth(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (auth.role !== "teacher" && auth.role !== "admin") {
      return NextResponse.json({ error: "Teachers only." }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const codeParam = searchParams.get("code");
    const cleanCode = codeParam ? decodeURIComponent(codeParam).trim().toUpperCase() : "";

    if (!cleanCode) {
      return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
    }

    // 1. Fetch assignment details
    const asgRows = await withDbRetry(async () => {
      return await db
        .select({
          id: assignments.id,
          teacher_id: assignments.teacher_id,
          access_code: assignments.access_code,
          title: assignments.title,
          subject_code: assignments.subject_code,
          cohort_name: teacherCohorts.name,
          total_marks: assignments.total_marks,
          deadline: assignments.deadline,
        })
        .from(assignments)
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .where(sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`)
        .limit(1);
    });

    if (asgRows.length === 0) {
      const fallbackRows = await withDbRetry(async () => {
        return await db
          .select({
            id: assignments.id,
            teacher_id: assignments.teacher_id,
            access_code: assignments.access_code,
            title: assignments.title,
            subject_code: assignments.subject_code,
            cohort_name: teacherCohorts.name,
            total_marks: assignments.total_marks,
            deadline: assignments.deadline,
          })
          .from(assignments)
          .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
          .where(eq(assignments.access_code, cleanCode))
          .limit(1);
      });

      if (fallbackRows.length === 0) {
        return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
      }
      asgRows.push(...fallbackRows);
    }

    if (asgRows[0].teacher_id !== auth.userId) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const asg = asgRows[0];

    // 2. Fetch all student submissions for this assignment
    const submissionsList = await withDbRetry(async () => {
      return await db
        .select({
          id: studentSubmissions.id,
          student_name: studentSubmissions.student_name,
          candidate_number: studentSubmissions.candidate_number,
          file_path: studentSubmissions.file_path,
          submission_status: studentSubmissions.submission_status,
          total_marks_awarded: studentSubmissions.total_marks_awarded,
          total_marks_available: studentSubmissions.total_marks_available,
          percentage: studentSubmissions.percentage,
          grade: studentSubmissions.grade,
          is_late: studentSubmissions.is_late,
          created_at: studentSubmissions.created_at,
        })
        .from(studentSubmissions)
        .where(eq(studentSubmissions.assignment_id, asg.id))
        .orderBy(desc(studentSubmissions.created_at));
    });

    return NextResponse.json({
      assignment: asg,
      submissions: submissionsList,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load submissions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
