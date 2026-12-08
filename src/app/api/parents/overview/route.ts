import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { neon } from "@neondatabase/serverless";
import { db, withDbRetry } from "@/lib/db";
import {
  assignments,
  parentStudentLinks,
  studentSubmissions,
  teacherCohorts,
  teacherStudentLinks,
  users,
} from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
    if (!payload?.sub || payload.role !== "parent") {
      return NextResponse.json({ error: "Parent account required." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const studentId = (searchParams.get("student_id") || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "student_id is required." }, { status: 400 });
    }

    // Verify active parent-student link
    const linkRows = await withDbRetry(async () => {
      return await db
        .select()
        .from(parentStudentLinks)
        .where(
          and(
            eq(parentStudentLinks.parent_id, payload.sub),
            eq(parentStudentLinks.student_id, studentId),
            eq(parentStudentLinks.status, "active")
          )
        )
        .limit(1);
    });

    if (linkRows.length === 0) {
      return NextResponse.json({ error: "You do not have active access to this student." }, { status: 403 });
    }

    // 1. Student profile & enrolled cohorts
    const [studentRows, cohortLinks] = await Promise.all([
      withDbRetry(async () => {
        return await db
          .select({
            id: users.id,
            full_name: users.full_name,
            email: users.email,
            candidate_number: users.candidate_number,
            class_name: users.class_name,
          })
          .from(users)
          .where(eq(users.id, studentId))
          .limit(1);
      }),
      withDbRetry(async () => {
        return await db
          .select({
            cohort_id: teacherCohorts.id,
            cohort_name: teacherCohorts.name,
            subject_code: teacherCohorts.subject_code,
            session_term: teacherCohorts.session_term,
          })
          .from(teacherStudentLinks)
          .innerJoin(teacherCohorts, eq(teacherStudentLinks.cohort_id, teacherCohorts.id))
          .where(eq(teacherStudentLinks.student_id, studentId));
      }),
    ]);

    const student = studentRows[0];
    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }

    // 2. Graded reports
    const reportRows = await withDbRetry(async () => {
      return await db
        .select({
          id: studentSubmissions.id,
          total_marks_awarded: studentSubmissions.total_marks_awarded,
          total_marks_available: studentSubmissions.total_marks_available,
          teacher_score_override: studentSubmissions.teacher_score_override,
          teacher_feedback: studentSubmissions.teacher_feedback,
          percentage: studentSubmissions.percentage,
          grade: studentSubmissions.grade,
          submission_status: studentSubmissions.submission_status,
          created_at: studentSubmissions.created_at,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          subject_code: assignments.subject_code,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(
          and(
            eq(studentSubmissions.user_id, studentId),
            ne(studentSubmissions.submission_status, "PENDING_GRADING")
          )
        )
        .orderBy(desc(studentSubmissions.created_at))
        .limit(20);
    });

    const pcts = reportRows.map((r) => {
      const n = parseFloat(String(r.percentage).replace("%", ""));
      return Number.isFinite(n) ? n : 0;
    });
    const avgScore = pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
    const bestScore = pcts.length > 0 ? Math.round(Math.max(...pcts)) : 0;

    // 3. Attendance summary
    let attendanceSummary = {
      total_sessions: 0,
      present_count: 0,
      late_count: 0,
      absent_count: 0,
      attendance_rate: 0,
    };
    if (process.env.DATABASE_URL) {
      try {
        const sql = neon(process.env.DATABASE_URL);
        const attRows = (await sql.query(
          `SELECT status FROM attendance_records WHERE student_key = $1`,
          [studentId]
        )) as Array<{ status: string }>;
        let present = 0;
        let late = 0;
        let absent = 0;
        for (const r of attRows) {
          const st = (r.status || "").toUpperCase();
          if (st === "PRESENT") present++;
          else if (st === "LATE") late++;
          else if (st === "ABSENT") absent++;
        }
        const total = attRows.length;
        attendanceSummary = {
          total_sessions: total,
          present_count: present,
          late_count: late,
          absent_count: absent,
          attendance_rate: total > 0 ? Math.round(((present + late) / total) * 100) : 0,
        };
      } catch {
        // ignore if attendance table doesn't exist yet
      }
    }

    // 4. Upcoming assignments/exams for enrolled cohorts
    const enrolledCohortIds = cohortLinks.map((c) => c.cohort_id);
    let upcomingTasks: Array<{
      id: string;
      title: string;
      type: string;
      subject_code: string;
      deadline: Date;
      is_online: boolean;
    }> = [];
    if (enrolledCohortIds.length > 0) {
      upcomingTasks = await withDbRetry(async () => {
        return await db
          .select({
            id: assignments.id,
            title: assignments.title,
            type: assignments.type,
            subject_code: assignments.subject_code,
            deadline: assignments.deadline,
            is_online: assignments.is_online,
          })
          .from(assignments)
          .where(
            and(
              inArray(assignments.cohort_id, enrolledCohortIds),
              gte(assignments.deadline, new Date())
            )
          )
          .orderBy(assignments.deadline)
          .limit(8);
      });
    }

    return NextResponse.json({
      student,
      cohorts: cohortLinks,
      stats: {
        graded_count: reportRows.length,
        avg_score: avgScore,
        best_score: bestScore,
        attendance_rate: attendanceSummary.attendance_rate,
      },
      attendance: attendanceSummary,
      recent_reports: reportRows,
      upcoming_tasks: upcomingTasks,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load child overview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
