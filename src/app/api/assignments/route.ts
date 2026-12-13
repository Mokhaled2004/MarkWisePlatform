import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq, desc, sql, and, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, teacherCohorts, studentSubmissions, users, teacherStudentLinks } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { isStudentEnrolledInCohort, verifyDropLinkAuth } from "@/lib/server/droplink";
import { getParentEnrolledScope } from "@/lib/server/parent-scope";
import { ensureAssignmentFolders } from "@/lib/server/storage";
import { resolveCohortSlugById } from "@/lib/server/cohort-paths";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");
    const codeParam = searchParams.get("code");
    const typeParam = searchParams.get("type");

    // If query by ?code=HW-..., return the specific assignment for the student portal
    if (codeParam) {
      const auth = verifyDropLinkAuth(request);
      if (!auth) {
        return NextResponse.json(
          { error: "Please sign in with your student account to access this submission link.", auth_required: true },
          { status: 401 }
        );
      }

      const cleanCode = codeParam.trim().toUpperCase();
      const single = await withDbRetry(async () => {
        return await db
          .select({
            id: assignments.id,
            access_code: assignments.access_code,
            title: assignments.title,
            description: assignments.description,
            subject_code: assignments.subject_code,
            type: assignments.type,
            duration_minutes: assignments.duration_minutes,
            is_online: assignments.is_online,
            resources: assignments.resources,
            total_marks: assignments.total_marks,
            deadline: assignments.deadline,
            allow_late: assignments.allow_late,
            is_active: assignments.is_active,
            cohort_id: assignments.cohort_id,
            cohort_name: teacherCohorts.name,
            teacher_name: users.full_name,
          })
          .from(assignments)
          .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
          .leftJoin(users, eq(assignments.teacher_id, users.id))
          .where(sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`)
          .limit(1);
      });

      let asg = single[0] || null;

      if (!asg) {
        // Try raw equality
        const fallback = await withDbRetry(async () => {
          return await db
            .select({
              id: assignments.id,
              access_code: assignments.access_code,
              title: assignments.title,
              description: assignments.description,
              subject_code: assignments.subject_code,
              type: assignments.type,
              duration_minutes: assignments.duration_minutes,
              is_online: assignments.is_online,
              resources: assignments.resources,
              total_marks: assignments.total_marks,
              deadline: assignments.deadline,
              allow_late: assignments.allow_late,
              is_active: assignments.is_active,
              cohort_id: assignments.cohort_id,
              cohort_name: teacherCohorts.name,
              teacher_name: users.full_name,
            })
            .from(assignments)
            .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
            .leftJoin(users, eq(assignments.teacher_id, users.id))
            .where(eq(assignments.access_code, cleanCode))
            .limit(1);
        });

        if (fallback.length > 0) {
          asg = fallback[0];
        }
      }

      if (!asg) {
        return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
      }

      if (auth.role === "student") {
        const enrolled = await isStudentEnrolledInCohort(asg.cohort_id, auth.userId);
        if (!enrolled) {
          return NextResponse.json(
            {
              error: "You are not enrolled in the cohort for this assignment. Join the cohort first or ask your teacher.",
              not_enrolled: true,
            },
            { status: 403 }
          );
        }

        const [userRows, subRows] = await Promise.all([
          withDbRetry(async () => {
            return await db
              .select({
                id: users.id,
                name: users.full_name,
                candidate_number: users.candidate_number,
              })
              .from(users)
              .where(eq(users.id, auth.userId))
              .limit(1);
          }),
          withDbRetry(async () => {
            return await db
              .select({
                id: studentSubmissions.id,
                submission_status: studentSubmissions.submission_status,
                grade: studentSubmissions.grade,
                total_marks_awarded: studentSubmissions.total_marks_awarded,
                total_marks_available: studentSubmissions.total_marks_available,
                file_path: studentSubmissions.file_path,
                created_at: studentSubmissions.created_at,
              })
              .from(studentSubmissions)
              .where(
                and(
                  eq(studentSubmissions.assignment_id, asg.id),
                  eq(studentSubmissions.user_id, auth.userId)
                )
              )
              .limit(1);
          }),
        ]);

        const u = userRows[0];
        const studentIdentity = u
          ? {
              id: u.id,
              name: u.name,
              candidate_number: u.candidate_number || `ST-${u.id.replace("usr_", "").slice(0, 5).toUpperCase()}`,
            }
          : null;

        return NextResponse.json({
          assignment: asg,
          student: studentIdentity,
          existing_submission: subRows[0] || null,
        });
      }

      // Fetch enrolled students for teacher preview/autocomplete
      let rosterStudents: Array<{ id: string; name: string; candidate_number?: string | null }> = [];
      if (asg.cohort_id) {
        try {
          const links = await withDbRetry(async () => {
            return await db
              .select({
                id: users.id,
                name: users.full_name,
                className: users.class_name,
                candidateNumber: users.candidate_number,
              })
              .from(teacherStudentLinks)
              .innerJoin(users, eq(teacherStudentLinks.student_id, users.id))
              .where(eq(teacherStudentLinks.cohort_id, asg.cohort_id));
          });

          rosterStudents = links.map((l) => {
            let cand = l.candidateNumber || "";
            if (!cand && l.className && l.className.startsWith("Candidate: ")) {
              cand = l.className.replace("Candidate: ", "").trim();
            }
            return {
              id: l.id,
              name: l.name,
              candidate_number: cand || `ST-${l.id.replace("usr_", "").slice(0, 5).toUpperCase()}`,
            };
          });
        } catch (e) {
          console.warn("Could not fetch cohort roster for autocomplete:", e);
        }
      }

      return NextResponse.json({ assignment: asg, students: rosterStudents });
    }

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
      return NextResponse.json({ error: "Authentication required.", assignments: [] }, { status: 401 });
    }

    // Students and Parents only see assignments from enrolled cohorts
    let enrolledCohortIds: string[] | null = null;
    if (userRole === "student" && userId) {
      const links = await withDbRetry(async () => {
        return await db
          .select({ cohortId: teacherStudentLinks.cohort_id })
          .from(teacherStudentLinks)
          .where(eq(teacherStudentLinks.student_id, userId));
      });
      enrolledCohortIds = Array.from(
        new Set(links.map((l) => l.cohortId).filter((id): id is string => Boolean(id)))
      );
      if (enrolledCohortIds.length === 0) {
        return NextResponse.json({ assignments: [] });
      }
      if (cohortId && !enrolledCohortIds.includes(cohortId)) {
        return NextResponse.json({ assignments: [] });
      }
    } else if (userRole === "parent" && userId) {
      const scope = await getParentEnrolledScope(userId);
      enrolledCohortIds = scope.cohortIds;
      if (enrolledCohortIds.length === 0) {
        return NextResponse.json({ assignments: [] });
      }
      if (cohortId && !enrolledCohortIds.includes(cohortId)) {
        return NextResponse.json({ assignments: [] });
      }
    }

    const assignmentList = await withDbRetry(async () => {
      let query = db
        .select({
          id: assignments.id,
          access_code: assignments.access_code,
          teacher_id: assignments.teacher_id,
          cohort_id: assignments.cohort_id,
          cohort_name: teacherCohorts.name,
          title: assignments.title,
          description: assignments.description,
          subject_code: assignments.subject_code,
          paper_id: assignments.paper_id,
          type: assignments.type,
          duration_minutes: assignments.duration_minutes,
          is_online: assignments.is_online,
          resources: assignments.resources,
          total_marks: assignments.total_marks,
          deadline: assignments.deadline,
          allow_late: assignments.allow_late,
          is_active: assignments.is_active,
          created_at: assignments.created_at,
        })
        .from(assignments)
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id));

      const conditions = [];

      if (enrolledCohortIds !== null) {
        if (cohortId) {
          conditions.push(eq(assignments.cohort_id, cohortId));
        } else {
          conditions.push(inArray(assignments.cohort_id, enrolledCohortIds));
        }
      } else {
        conditions.push(eq(assignments.teacher_id, userId));
        if (cohortId) {
          conditions.push(eq(assignments.cohort_id, cohortId));
        }
      }

      if (typeParam === "exam_quiz" || typeParam === "exams") {
        conditions.push(sql`${assignments.type} IN ('exam', 'quiz')`);
      } else if (typeParam === "classified_pastpaper" || typeParam === "classified") {
        conditions.push(sql`(${assignments.type} IN ('classified', 'pastpaper') OR ${assignments.type} IS NULL)`);
      } else if (typeParam) {
        conditions.push(eq(assignments.type, typeParam));
      }

      if (conditions.length > 0) {
        return await query.where(and(...conditions)).orderBy(desc(assignments.created_at));
      }

      return await query.orderBy(desc(assignments.created_at));
    });

    // Enrich with batched submission counts (teachers) or personal submission status (students)
    const assignmentIds = assignmentList.map((a) => a.id);
    const countMap = new Map<string, number>();
    const mySubMap = new Map<string, any>();

    if (assignmentIds.length > 0) {
      if (userRole === "student" && userId) {
        const mySubs = await withDbRetry(async () => {
          return await db
            .select({
              id: studentSubmissions.id,
              assignment_id: studentSubmissions.assignment_id,
              submission_status: studentSubmissions.submission_status,
              grade: studentSubmissions.grade,
              total_marks_awarded: studentSubmissions.total_marks_awarded,
              total_marks_available: studentSubmissions.total_marks_available,
              created_at: studentSubmissions.created_at,
            })
            .from(studentSubmissions)
            .where(
              and(
                inArray(studentSubmissions.assignment_id, assignmentIds),
                eq(studentSubmissions.user_id, userId!)
              )
            );
        });
        for (const s of mySubs) {
          if (s.assignment_id && !mySubMap.has(s.assignment_id)) {
            const isReviewed = s.submission_status === "REVIEWED";
            mySubMap.set(s.assignment_id, {
              id: s.id,
              submission_status: isReviewed ? s.submission_status : "PENDING_GRADING",
              grade: isReviewed ? s.grade : "PENDING",
              total_marks_awarded: isReviewed ? s.total_marks_awarded : 0,
              total_marks_available: s.total_marks_available,
              created_at: s.created_at,
            });
          }
        }
      } else {
        const counts = await withDbRetry(async () => {
          return await db
            .select({
              assignment_id: studentSubmissions.assignment_id,
              count: sql<number>`count(*)::int`,
            })
            .from(studentSubmissions)
            .where(inArray(studentSubmissions.assignment_id, assignmentIds))
            .groupBy(studentSubmissions.assignment_id);
        });
        for (const row of counts) {
          if (row.assignment_id) {
            countMap.set(row.assignment_id, Number(row.count || 0));
          }
        }
      }
    }

    const enriched = assignmentList.map((asg) =>
      userRole === "student" && userId
        ? {
            ...asg,
            submissions_count: 0,
            my_submission: mySubMap.get(asg.id) || null,
          }
        : {
            ...asg,
            submissions_count: countMap.get(asg.id) ?? 0,
          }
    );

    return NextResponse.json({ assignments: enriched });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load assignments.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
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
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const userCheck = await db.select({ id: users.id }).from(users).where(eq(users.id, teacherId)).limit(1);
    if (userCheck.length === 0) {
      return NextResponse.json({ error: "Teacher account not found." }, { status: 401 });
    }
    const validTeacherId = userCheck[0].id;

    const body = await request.json();
    const {
      title,
      cohort_id,
      deadline,
      description,
      total_marks,
      allow_late,
      paper_id,
      type,
      duration_minutes,
      is_online,
      resources,
    } = body;

    const cleanType = (type || "classified").toLowerCase();

    if (!title?.trim() || !cohort_id || !deadline) {
      return NextResponse.json(
        { detail: "Assignment title, target cohort, and deadline are required." },
        { status: 400 }
      );
    }

    // Retrieve cohort to inherit subject_code directly - ZERO redundant selection!
    const cohortRows = await withDbRetry(async () => {
      return await db.select().from(teacherCohorts).where(eq(teacherCohorts.id, cohort_id)).limit(1);
    });

    if (cohortRows.length === 0) {
      return NextResponse.json(
        { detail: "Selected cohort not found. Please choose a valid cohort." },
        { status: 404 }
      );
    }

    const targetCohort = cohortRows[0];
    const inheritedSubjectCode = targetCohort.subject_code;

    // Generate unique short code: e.g. EXAM-0580-4D9A, QUIZ-0580-..., PP-..., HW-...
    const cleanSubject = inheritedSubjectCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4) || "IGCSE";
    const randomHex = crypto.randomBytes(2).toString("hex").toUpperCase();
    const prefix = cleanType === "exam" ? "EXAM" : cleanType === "quiz" ? "QUIZ" : cleanType === "pastpaper" ? "PP" : "HW";
    const accessCode = `${prefix}-${cleanSubject}-${randomHex}`;

    const newId = `asg_${crypto.randomUUID()}`;

    const inserted = await withDbRetry(async () => {
      return await db
        .insert(assignments)
        .values({
          id: newId,
          access_code: accessCode,
          teacher_id: validTeacherId,
          cohort_id: targetCohort.id,
          title: title.trim(),
          description: description?.trim() || null,
          subject_code: inheritedSubjectCode,
          paper_id: paper_id || null,
          type: cleanType,
          duration_minutes: duration_minutes ? Number(duration_minutes) : null,
          is_online: is_online !== false,
          resources: Array.isArray(resources) ? resources : [],
          total_marks: Number(total_marks) || 75,
          deadline: new Date(deadline),
          allow_late: allow_late !== false,
          is_active: true,
          created_at: new Date(),
        })
        .returning();
    });

    try {
      const cohortSlug = await resolveCohortSlugById(targetCohort.id);
      await ensureAssignmentFolders({
        cohortSlug,
        type: cleanType,
        assignmentId: newId,
        title: title.trim(),
      });
    } catch (fsErr) {
      console.warn("Could not pre-create assignment folders:", fsErr);
    }

    return NextResponse.json({
      assignment: {
        ...inserted[0],
        cohort_name: targetCohort.name,
        submissions_count: 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create assignment.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const codeParam = searchParams.get("code");
    const cleanCode = codeParam ? decodeURIComponent(codeParam).trim().toUpperCase() : "";

    if (!cleanCode) {
      return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
    }

    const body = await request.json();
    const updates: Partial<typeof assignments.$inferInsert> = {};
    if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();
    if (body.description !== undefined) updates.description = body.description ? String(body.description) : null;
    if (body.total_marks !== undefined) updates.total_marks = Number(body.total_marks) || 100;
    if (body.deadline) updates.deadline = new Date(body.deadline);
    if (typeof body.allow_late === "boolean") updates.allow_late = body.allow_late;
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (typeof body.is_online === "boolean") updates.is_online = body.is_online;
    if (Array.isArray(body.resources)) updates.resources = body.resources;
    if (typeof body.type === "string" && body.type.trim()) updates.type = body.type.trim().toLowerCase();

    const updated = await withDbRetry(async () => {
      return await db
        .update(assignments)
        .set(updates)
        .where(sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`)
        .returning();
    });

    if (updated.length === 0) {
      return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    }

    return NextResponse.json({ assignment: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update assignment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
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
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const codeParam = searchParams.get("code");
    const cleanCode = codeParam ? decodeURIComponent(codeParam).trim().toUpperCase() : "";

    if (!cleanCode) {
      return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
    }

    const existing = await withDbRetry(async () => {
      return await db
        .select({ id: assignments.id })
        .from(assignments)
        .where(
          and(
            sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`,
            eq(assignments.teacher_id, userId!)
          )
        )
        .limit(1);
    });

    if (existing.length === 0) {
      return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    }

    await withDbRetry(async () => {
      await db.delete(studentSubmissions).where(eq(studentSubmissions.assignment_id, existing[0].id));
      await db.delete(assignments).where(eq(assignments.id, existing[0].id));
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete assignment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
