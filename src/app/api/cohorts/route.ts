import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq, desc, sql, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { teacherCohorts, teacherStudentLinks, assignments, studentSubmissions, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { buildCohortFolderName, ensureCohortFolders } from "@/lib/server/storage";

let ensuredActiveCohortColumn = false;

async function ensureActiveCohortColumn() {
  if (ensuredActiveCohortColumn) return;
  try {
    await db.execute(
      sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS active_cohort_id VARCHAR(100)`
    );
    ensuredActiveCohortColumn = true;
  } catch (err) {
    console.warn("Could not ensure users.active_cohort_id column:", err);
  }
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let userRole: string | null = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim();
      const payload = verifyToken(token);
      if (payload?.sub) {
        userId = payload.sub;
        userRole = payload.role || null;
      }
    }

    if (!userId) {
      return NextResponse.json({ detail: "Authentication required.", cohorts: [] }, { status: 401 });
    }

    const cohorts = await withDbRetry(async () => {
      // Students only see cohorts they are enrolled in
      if (userRole === "student" && userId) {
        const links = await db
          .select({ cohortId: teacherStudentLinks.cohort_id })
          .from(teacherStudentLinks)
          .where(eq(teacherStudentLinks.student_id, userId));

        const enrolledIds = Array.from(
          new Set(links.map((l) => l.cohortId).filter((id): id is string => Boolean(id)))
        );

        if (enrolledIds.length === 0) {
          return [];
        }

        return await db
          .select()
          .from(teacherCohorts)
          .where(inArray(teacherCohorts.id, enrolledIds))
          .orderBy(desc(teacherCohorts.created_at));
      }

      // Teachers see their own cohorts
      const query = db.select().from(teacherCohorts);
      if (userId) {
        return await query
          .where(eq(teacherCohorts.teacher_id, userId))
          .orderBy(desc(teacherCohorts.created_at));
      }
      return await query.orderBy(desc(teacherCohorts.created_at));
    });

    // Batch student counts, real average score, and pending papers across all cohorts in 2 queries
    const cohortIds = cohorts.map((c) => c.id);
    const studentCountMap = new Map<string, number>();
    const statsMap = new Map<string, { pending: number; sumAwarded: number; sumAvailable: number }>();

    if (cohortIds.length > 0) {
      try {
        const [linkCounts, allSubs] = await withDbRetry(async () => {
          return await Promise.all([
            db
              .select({
                cohort_id: teacherStudentLinks.cohort_id,
                count: sql<number>`count(*)::int`,
              })
              .from(teacherStudentLinks)
              .where(inArray(teacherStudentLinks.cohort_id, cohortIds))
              .groupBy(teacherStudentLinks.cohort_id),
            db
              .select({
                cohort_id: assignments.cohort_id,
                submission_status: studentSubmissions.submission_status,
                total_marks_awarded: studentSubmissions.total_marks_awarded,
                teacher_score_override: studentSubmissions.teacher_score_override,
                total_marks_available: studentSubmissions.total_marks_available,
              })
              .from(studentSubmissions)
              .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
              .where(inArray(assignments.cohort_id, cohortIds)),
          ]);
        });

        for (const row of linkCounts) {
          if (row.cohort_id) {
            studentCountMap.set(row.cohort_id, Number(row.count || 0));
          }
        }

        for (const sub of allSubs) {
          if (!sub.cohort_id) continue;
          const cur = statsMap.get(sub.cohort_id) || { pending: 0, sumAwarded: 0, sumAvailable: 0 };
          if (sub.submission_status === "PENDING_GRADING") {
            cur.pending += 1;
          }
          if (sub.submission_status === "AI_GRADED" || sub.submission_status === "REVIEWED") {
            const awarded =
              sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
                ? sub.teacher_score_override
                : sub.total_marks_awarded || 0;
            const available = sub.total_marks_available || 0;
            if (available > 0) {
              cur.sumAwarded += awarded;
              cur.sumAvailable += available;
            }
          }
          statsMap.set(sub.cohort_id, cur);
        }
      } catch {
        // fallback to zeroed stats on transient error
      }
    }

    const cohortsWithCounts = cohorts.map((c) => {
      const st = statsMap.get(c.id);
      const averageScore =
        st && st.sumAvailable > 0
          ? Math.round((st.sumAwarded / st.sumAvailable) * 1000) / 10
          : 0;
      return {
        ...c,
        students_count: studentCountMap.get(c.id) ?? 0,
        average_score: averageScore,
        pending_papers: st?.pending ?? 0,
      };
    });

    let savedActiveCohortId: string | null = null;
    try {
      await ensureActiveCohortColumn();
      const prefRes = await db.execute(
        sql`SELECT active_cohort_id FROM users WHERE id = ${userId} LIMIT 1`
      );
      const firstRow = Array.isArray(prefRes)
        ? (prefRes[0] as { active_cohort_id?: string | null } | undefined)
        : (prefRes as unknown as { rows?: Array<{ active_cohort_id?: string | null }> })?.rows?.[0];
      savedActiveCohortId = firstRow?.active_cohort_id || null;
    } catch {
      savedActiveCohortId = null;
    }

    return NextResponse.json({
      cohorts: cohortsWithCounts,
      active_cohort_id: savedActiveCohortId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load cohorts.";
    return NextResponse.json({ detail: message, cohorts: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim();
      const payload = verifyToken(token);
      if (payload?.role === "student") {
        return NextResponse.json(
          { detail: "Students cannot create cohorts. Use a join code to enroll." },
          { status: 403 }
        );
      }
      if (payload?.sub) {
        teacherId = payload.sub;
      }
    }

    if (!teacherId) {
      return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
    }

    // Ensure teacherId exists in users table
    let validTeacherId: string = teacherId;
    let validTeacherName: string = "teacher";
    const userCheck = await db.select({ id: users.id, full_name: users.full_name }).from(users).where(eq(users.id, teacherId)).limit(1);
    if (userCheck.length === 0) {
      return NextResponse.json({ detail: "Teacher account not found." }, { status: 401 });
    }
    validTeacherId = userCheck[0].id;
    validTeacherName = userCheck[0].full_name || "teacher";

    const body = await request.json();
    const { name, session_term, subject_code, unit_codes, grading_scale } = body;

    if (!name || !session_term) {
      return NextResponse.json(
        { detail: "Cohort name and session term are required." },
        { status: 400 }
      );
    }

    const normalizedUnits: string[] = Array.isArray(unit_codes)
      ? Array.from(
          new Set(
            unit_codes
              .map((u) => String(u || "").trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : [];

    // Generate memorable join code (e.g. JUN26-YMA0-4F2A)
    const cleanSession = session_term.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 5) || "SES26";
    const cleanSubject = (subject_code || "YMA01").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4);
    const randomHex = crypto.randomBytes(2).toString("hex").toUpperCase();
    const classCode = `${cleanSession}-${cleanSubject}-${randomHex}`;

    const newId = `coh_${crypto.randomUUID()}`;

    const normalizedScale = grading_scale === "9-1" ? "9-1" : "A*-G";
    const inserted = await withDbRetry(async () => {
      return await db
        .insert(teacherCohorts)
        .values({
          id: newId,
          teacher_id: validTeacherId,
          name: name.trim(),
          session_term: session_term.trim(),
          subject_code: subject_code?.trim() || "YMA01",
          unit_codes: normalizedUnits,
          grading_scale: normalizedScale,
          class_code: classCode,
          is_active: true,
          created_at: new Date(),
        })
        .returning();
    });

    try {
      const cohortSlug = buildCohortFolderName(inserted[0].name, validTeacherName, validTeacherId);
      await ensureCohortFolders(cohortSlug);
    } catch (fsErr) {
      console.warn("Could not pre-create cohort folders:", fsErr);
    }

    return NextResponse.json({ cohort: inserted[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create cohort.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        userId = payload.sub;
      }
    }
    if (!userId) {
      return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const rawId = typeof body?.active_cohort_id === "string" ? body.active_cohort_id.trim() : "";
    const activeCohortId = rawId || null;

    await ensureActiveCohortColumn();
    await db.execute(
      sql`UPDATE users SET active_cohort_id = ${activeCohortId} WHERE id = ${userId}`
    );

    return NextResponse.json({ success: true, active_cohort_id: activeCohortId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save active cohort.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
