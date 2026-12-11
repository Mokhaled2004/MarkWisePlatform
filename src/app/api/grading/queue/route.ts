import { NextResponse } from "next/server";
import { eq, desc, and, inArray, isNotNull } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherCohorts, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");
    const statusFilter = searchParams.get("status");

    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        teacherId = payload.sub;
      }
    }

    if (!teacherId) {
      return NextResponse.json({ error: "Authentication required.", queue: [] }, { status: 401 });
    }

    const rows = await withDbRetry(async () => {
      const conditions = [];

      if (teacherId) {
        conditions.push(eq(assignments.teacher_id, teacherId));
      }
      if (cohortId) {
        conditions.push(eq(assignments.cohort_id, cohortId));
      }
      if (statusFilter && statusFilter !== "ALL") {
        if (statusFilter === "PENDING") {
          conditions.push(eq(studentSubmissions.submission_status, "PENDING_GRADING"));
        } else if (statusFilter === "GRADED") {
          conditions.push(inArray(studentSubmissions.submission_status, ["AI_GRADED", "GRADED"]));
        } else if (statusFilter === "REVIEWED") {
          conditions.push(eq(studentSubmissions.submission_status, "REVIEWED"));
        }
      }

      const query = db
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
          file_path: studentSubmissions.file_path,
          submission_status: studentSubmissions.submission_status,
          is_late: studentSubmissions.is_late,
          created_at: studentSubmissions.created_at,
          student_avatar_url: users.avatar_url,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          assignment_code: assignments.access_code,
          assignment_paper_id: assignments.paper_id,
          assignment_question_map: assignments.question_map,
          subject_code: assignments.subject_code,
          cohort_id: assignments.cohort_id,
          cohort_name: teacherCohorts.name,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .leftJoin(users, eq(studentSubmissions.user_id, users.id));

      if (conditions.length > 0) {
        return await query
          .where(and(...conditions))
          .orderBy(desc(studentSubmissions.created_at));
      }

      return await query.orderBy(desc(studentSubmissions.created_at));
    });

    // Enrich any submissions without user_id by matching candidate_number or student_name to users with avatars
    const needsAvatar = rows.some((r) => !r.student_avatar_url);
    let enrichedRows = rows;
    if (needsAvatar) {
      const avatarUsers = await withDbRetry(async () => {
        return await db
          .select({
            full_name: users.full_name,
            candidate_number: users.candidate_number,
            avatar_url: users.avatar_url,
          })
          .from(users)
          .where(isNotNull(users.avatar_url));
      });

      const byCandidate = new Map<string, string>();
      const byName = new Map<string, string>();
      for (const u of avatarUsers) {
        if (!u.avatar_url) continue;
        if (u.candidate_number) byCandidate.set(u.candidate_number.trim(), u.avatar_url);
        if (u.full_name) byName.set(u.full_name.trim().toLowerCase(), u.avatar_url);
      }

      enrichedRows = rows.map((r) => {
        if (r.student_avatar_url) return r;
        const candMatch = r.candidate_number ? byCandidate.get(r.candidate_number.trim()) : undefined;
        const nameMatch = r.student_name ? byName.get(r.student_name.trim().toLowerCase()) : undefined;
        return {
          ...r,
          student_avatar_url: candMatch || nameMatch || null,
        };
      });
    }

    return NextResponse.json({ submissions: enrichedRows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load grading queue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
