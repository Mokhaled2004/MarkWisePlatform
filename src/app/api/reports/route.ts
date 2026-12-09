import { NextResponse } from "next/server";
import { eq, desc, and, ne, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherCohorts } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentActiveStudentIds } from "@/lib/server/parent-scope";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");
    const studentFilter = searchParams.get("student");

    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        userId = payload.sub;
        userRole = payload.role || "teacher";
      }
    }

    let parentStudentIds: string[] | null = null;
    if (userId && userRole === "parent") {
      parentStudentIds = await getParentActiveStudentIds(userId);
      if (parentStudentIds.length === 0) {
        return NextResponse.json({ reports: [] });
      }
    }

    const rows = await withDbRetry(async () => {
      const conditions = [ne(studentSubmissions.submission_status, "PENDING_GRADING")];

      if (userId) {
        if (userRole === "student") {
          conditions.push(eq(studentSubmissions.user_id, userId));
        } else if (userRole === "parent" && parentStudentIds) {
          conditions.push(inArray(studentSubmissions.user_id, parentStudentIds));
        } else {
          conditions.push(eq(assignments.teacher_id, userId));
        }
      }
      if (cohortId) {
        conditions.push(eq(assignments.cohort_id, cohortId));
      }
      if (studentFilter && studentFilter !== "ALL") {
        conditions.push(eq(studentSubmissions.student_name, studentFilter));
      }

      return await db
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
          submission_status: studentSubmissions.submission_status,
          created_at: studentSubmissions.created_at,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          assignment_code: assignments.access_code,
          subject_code: assignments.subject_code,
          cohort_id: assignments.cohort_id,
          cohort_name: teacherCohorts.name,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .where(and(...conditions))
        .orderBy(desc(studentSubmissions.created_at));
    });

    // Hide INCOMPLETE (failed AI run) reports from students & parents
    const visibleRows =
      userRole === "student" || userRole === "parent"
        ? rows.filter((r: any) => {
            const g = String(r.grade || "").trim().toUpperCase();
            const rd = r.report_data && typeof r.report_data === "object" ? (r.report_data as any) : null;
            return g !== "INCOMPLETE" && !rd?.is_incomplete;
          })
        : rows;

    return NextResponse.json({ reports: visibleRows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load reports.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function gradeFromPct(pctNum: number): string {
  return pctNum >= 90
    ? "A*"
    : pctNum >= 80
    ? "A"
    : pctNum >= 70
    ? "B"
    : pctNum >= 60
    ? "C"
    : pctNum >= 50
    ? "D"
    : "U";
}

export async function PATCH(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.role) userRole = payload.role;
    }

    if (userRole === "student") {
      return NextResponse.json({ error: "Students cannot approve reports." }, { status: 403 });
    }

    const body = await request.json();

    // Bulk approve all unreviewed reports
    if (body.action === "bulk_approve") {
      const ids: string[] = Array.isArray(body.ids)
        ? body.ids.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0)
        : [];

      if (ids.length === 0) {
        return NextResponse.json({ error: "No report IDs provided." }, { status: 400 });
      }

      const rows = await withDbRetry(async () => {
        return await db
          .select()
          .from(studentSubmissions)
          .where(inArray(studentSubmissions.id, ids));
      });

      let updatedCount = 0;
      for (const sub of rows) {
        const effectiveAwarded =
          sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
            ? sub.teacher_score_override
            : sub.total_marks_awarded;
        const totalAvail = Math.max(1, sub.total_marks_available || 75);
        const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
        const computedGrade =
          !sub.grade || sub.grade === "—" || sub.grade === "PENDING"
            ? gradeFromPct(pctNum)
            : sub.grade;

        await withDbRetry(async () => {
          await db
            .update(studentSubmissions)
            .set({
              submission_status: "REVIEWED",
              percentage: `${pctNum}%`,
              grade: computedGrade,
            })
            .where(eq(studentSubmissions.id, sub.id));
        });
        updatedCount++;
      }

      return NextResponse.json({ success: true, updated_count: updatedCount });
    }

    // Single report review & score override
    const { id, teacher_score_override, teacher_feedback, submission_status } = body;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Submission id is required." }, { status: 400 });
    }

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
      teacher_score_override !== undefined &&
      teacher_score_override !== null &&
      teacher_score_override !== ""
        ? Number(teacher_score_override)
        : sub.teacher_score_override;

    const effectiveAwarded =
      overrideNum !== null && overrideNum !== undefined
        ? overrideNum
        : sub.total_marks_awarded;
    const totalAvail = Math.max(1, sub.total_marks_available || 75);
    const pctNum = Math.round((effectiveAwarded / totalAvail) * 100);
    const newGrade = gradeFromPct(pctNum);

    const updated = await withDbRetry(async () => {
      return await db
        .update(studentSubmissions)
        .set({
          teacher_score_override: overrideNum,
          teacher_feedback:
            teacher_feedback !== undefined ? teacher_feedback : sub.teacher_feedback,
          submission_status: submission_status || "REVIEWED",
          percentage: `${pctNum}%`,
          grade: newGrade,
        })
        .where(eq(studentSubmissions.id, id))
        .returning();
    });

    return NextResponse.json({ submission: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save review.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
