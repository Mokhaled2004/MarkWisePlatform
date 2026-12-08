import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq, desc, sql, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { teacherCohorts, teacherStudentLinks, assignments, studentSubmissions, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { buildCohortFolderName, ensureCohortFolders } from "@/lib/server/storage";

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

    // Also get student counts, real average score, and pending papers for each cohort
    const cohortsWithCounts = await Promise.all(
      cohorts.map(async (c) => {
        try {
          const [links, cohortSubs] = await withDbRetry(async () => {
            return await Promise.all([
              db
                .select({ count: sql<number>`count(*)` })
                .from(teacherStudentLinks)
                .where(eq(teacherStudentLinks.cohort_id, c.id)),
              db
                .select({
                  submission_status: studentSubmissions.submission_status,
                  total_marks_awarded: studentSubmissions.total_marks_awarded,
                  teacher_score_override: studentSubmissions.teacher_score_override,
                  total_marks_available: studentSubmissions.total_marks_available,
                })
                .from(studentSubmissions)
                .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
                .where(eq(assignments.cohort_id, c.id)),
            ]);
          });

          const count = Number(links[0]?.count || 0);
          let pendingPapers = 0;
          let sumAwarded = 0;
          let sumAvailable = 0;

          for (const sub of cohortSubs) {
            if (sub.submission_status === "PENDING_GRADING") {
              pendingPapers += 1;
            }
            if (sub.submission_status === "AI_GRADED" || sub.submission_status === "REVIEWED") {
              const awarded =
                sub.teacher_score_override !== null && sub.teacher_score_override !== undefined
                  ? sub.teacher_score_override
                  : sub.total_marks_awarded || 0;
              const available = sub.total_marks_available || 0;
              if (available > 0) {
                sumAwarded += awarded;
                sumAvailable += available;
              }
            }
          }

          const averageScore =
            sumAvailable > 0 ? Math.round((sumAwarded / sumAvailable) * 1000) / 10 : 0;

          return {
            ...c,
            students_count: count,
            average_score: averageScore,
            pending_papers: pendingPapers,
          };
        } catch {
          return {
            ...c,
            students_count: 0,
            average_score: 0,
            pending_papers: 0,
          };
        }
      })
    );

    return NextResponse.json({ cohorts: cohortsWithCounts });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load cohorts.";
    return NextResponse.json({ detail: message, cohorts: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let teacherId = "usr_teacher_default";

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

    // Ensure teacherId exists in users table to prevent foreign key errors
    let validTeacherId: string = "usr_teacher_default";
    let validTeacherName: string = "teacher";
    try {
      const userCheck = await db.select({ id: users.id, full_name: users.full_name }).from(users).where(eq(users.id, teacherId)).limit(1);
      if (userCheck.length > 0) {
        validTeacherId = userCheck[0].id;
        validTeacherName = userCheck[0].full_name || "teacher";
      } else {
        const firstUser = await db.select({ id: users.id, full_name: users.full_name }).from(users).limit(1);
        if (firstUser.length > 0) {
          validTeacherId = firstUser[0].id;
          validTeacherName = firstUser[0].full_name || "teacher";
        }
      }
    } catch {
      validTeacherId = "usr_teacher_default";
    }

    const body = await request.json();
    const { name, session_term, subject_code } = body;

    if (!name || !session_term) {
      return NextResponse.json(
        { detail: "Cohort name and session term are required." },
        { status: 400 }
      );
    }

    // Generate memorable join code (e.g. JUN26-0580-4F2A)
    const cleanSession = session_term.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 5) || "SES26";
    const cleanSubject = (subject_code || "0580").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4);
    const randomHex = crypto.randomBytes(2).toString("hex").toUpperCase();
    const classCode = `${cleanSession}-${cleanSubject}-${randomHex}`;

    const newId = `coh_${crypto.randomUUID()}`;

    const inserted = await withDbRetry(async () => {
      return await db
        .insert(teacherCohorts)
        .values({
          id: newId,
          teacher_id: validTeacherId,
          name: name.trim(),
          session_term: session_term.trim(),
          subject_code: subject_code?.trim() || "0580 Extended",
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
