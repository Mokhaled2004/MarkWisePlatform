import { NextResponse } from "next/server";
import { eq, desc, sql, inArray, and } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { teacherCohorts, teacherStudentLinks, users, studentSubmissions, assignments, schools } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortFilterId = searchParams.get("cohort_id");

    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim();
      const payload = verifyToken(token);
      if (payload?.sub) {
        teacherId = payload.sub;
      }
    }

    if (!teacherId) {
      return NextResponse.json({ error: "Authentication required.", students: [] }, { status: 401 });
    }

    // 1. Get teacher's cohorts
    const teacherCohortList = await withDbRetry(async () => {
      return await db.select().from(teacherCohorts).where(eq(teacherCohorts.teacher_id, teacherId));
    });

    const cohortMap = new Map<string, string>();
    const cohortIds: string[] = [];
    for (const c of teacherCohortList) {
      cohortMap.set(c.id, c.name);
      cohortIds.push(c.id);
    }

    // Map to aggregate students by normalized name/id
    interface AggregatedStudent {
      id: string;
      name: string;
      email?: string | null;
      avatar_url?: string | null;
      candidate_number?: string | null;
      school_id?: string | null;
      school_name?: string | null;
      cohort_id?: string | null;
      cohort_name?: string | null;
      joined_at?: string | null;
      submissions_count: number;
      graded_count: number;
      average_score: number;
      avg_percentage: number;
      latest_grade?: string | null;
      last_active: string;
    }

    const studentsMap = new Map<string, AggregatedStudent>();
    const scoreTotals = new Map<string, { awarded: number; available: number }>();

    // 2. Fetch linked registered students
    try {
      const links = await withDbRetry(async () => {
        let q = db.select({
          linkId: teacherStudentLinks.id,
          cohortId: teacherStudentLinks.cohort_id,
          studentId: teacherStudentLinks.student_id,
          joinedAt: teacherStudentLinks.joined_at,
          userName: users.full_name,
          userEmail: users.email,
          avatarUrl: users.avatar_url,
          candidateNumber: users.candidate_number,
          schoolId: users.school_id,
          schoolName: schools.name,
        }).from(teacherStudentLinks)
        .leftJoin(users, eq(teacherStudentLinks.student_id, users.id))
        .leftJoin(schools, eq(users.school_id, schools.id));

        if (cohortFilterId) {
          if (!cohortIds.includes(cohortFilterId)) {
            return [];
          }
          return await q.where(
            and(
              eq(teacherStudentLinks.teacher_id, teacherId),
              eq(teacherStudentLinks.cohort_id, cohortFilterId)
            )
          );
        }
        return await q.where(eq(teacherStudentLinks.teacher_id, teacherId));
      });

      for (const row of links) {
        const studentKey = row.studentId.toLowerCase();
        studentsMap.set(studentKey, {
          id: row.studentId,
          name: row.userName || "Student",
          email: row.userEmail,
          avatar_url: row.avatarUrl || null,
          candidate_number: row.candidateNumber || null,
          school_id: row.schoolId || null,
          school_name: row.schoolName || null,
          cohort_id: row.cohortId,
          cohort_name: row.cohortId ? cohortMap.get(row.cohortId) || "Enrolled" : "General",
          joined_at: row.joinedAt ? new Date(row.joinedAt).toISOString() : null,
          submissions_count: 0,
          graded_count: 0,
          average_score: 0,
          avg_percentage: 0,
          latest_grade: null,
          last_active: row.joinedAt ? new Date(row.joinedAt).toISOString() : new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn("Could not query teacherStudentLinks:", e);
    }

    // 3. Fetch submissions from studentSubmissions linked to assignments
    try {
      // Find assignments
      let targetAssignmentIds: string[] = [];
      if (cohortIds.length > 0) {
        const asgs = await withDbRetry(async () => {
          let q = db.select({ id: assignments.id, cohort_id: assignments.cohort_id }).from(assignments);
          if (cohortFilterId) {
            return await q.where(eq(assignments.cohort_id, cohortFilterId));
          } else if (cohortIds.length > 0) {
            return await q.where(inArray(assignments.cohort_id, cohortIds));
          }
          return await q;
        });
        targetAssignmentIds = asgs.map(a => a.id);
      }

      const submissionsQuery = db.select().from(studentSubmissions);
      let submissionsList: (typeof studentSubmissions.$inferSelect)[] = [];
      if (targetAssignmentIds.length > 0) {
        submissionsList = await withDbRetry(async () => {
          return await submissionsQuery
            .where(inArray(studentSubmissions.assignment_id, targetAssignmentIds))
            .orderBy(desc(studentSubmissions.created_at));
        });
      } else if (!cohortFilterId && cohortIds.length === 0) {
        submissionsList = await withDbRetry(async () => {
          return await submissionsQuery.orderBy(desc(studentSubmissions.created_at));
        });
      }

      for (const sub of submissionsList) {
        const normKey = (sub.user_id || sub.student_name).trim().toLowerCase();
        let existing = studentsMap.get(normKey);

        const subDate = sub.created_at ? new Date(sub.created_at).toISOString() : new Date().toISOString();
        const isGraded = sub.submission_status === "AI_GRADED" || sub.submission_status === "REVIEWED";
        const awarded =
          sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
            ? sub.teacher_score_override
            : (sub.total_marks_awarded || 0);
        const available = sub.total_marks_available || 0;

        if (!existing) {
          existing = {
            id: sub.user_id || `guest_${normKey}`,
            name: sub.student_name,
            email: null,
            candidate_number: sub.candidate_number || null,
            cohort_id: cohortFilterId || null,
            cohort_name: cohortFilterId ? cohortMap.get(cohortFilterId) : (cohortIds.length > 0 ? cohortMap.get(cohortIds[0]) : "Active Cohort"),
            joined_at: subDate,
            submissions_count: 0,
            graded_count: 0,
            average_score: 0,
            avg_percentage: 0,
            latest_grade: null,
            last_active: subDate,
          };
          studentsMap.set(normKey, existing);
        }

        existing.submissions_count += 1;
        if (sub.candidate_number && !existing.candidate_number) {
          existing.candidate_number = sub.candidate_number;
        }
        if (new Date(subDate) > new Date(existing.last_active)) {
          existing.last_active = subDate;
        }

        if (isGraded && available > 0) {
          existing.graded_count += 1;
          if (!existing.latest_grade && sub.grade) {
            existing.latest_grade = sub.grade;
          }
          const totals = scoreTotals.get(normKey) || { awarded: 0, available: 0 };
          totals.awarded += awarded;
          totals.available += available;
          scoreTotals.set(normKey, totals);
          const pct = Math.round((totals.awarded / totals.available) * 1000) / 10;
          existing.avg_percentage = pct;
          existing.average_score = pct;
        }
      }
    } catch (e) {
      console.warn("Could not aggregate student submissions:", e);
    }

    const students = Array.from(studentsMap.values());
    return NextResponse.json({ students });
  } catch (error: unknown) {
    console.error("GET /api/students error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 }
    );
  }
}
