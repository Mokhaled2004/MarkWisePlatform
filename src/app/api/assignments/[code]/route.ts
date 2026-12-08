import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, teacherCohorts, users, teacherStudentLinks, studentSubmissions } from "@/lib/db/schema";
import { isStudentEnrolledInCohort, verifyDropLinkAuth } from "@/lib/server/droplink";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> | { code: string } }
) {
  try {
    const auth = verifyDropLinkAuth(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Please sign in with your student account to access this submission link.", auth_required: true },
        { status: 401 }
      );
    }

    const resolvedParams = await params;
    const rawCode = resolvedParams?.code;
    const cleanCode = rawCode ? decodeURIComponent(rawCode).trim().toUpperCase() : "";

    if (!cleanCode) {
      return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
    }

    const rows = await withDbRetry(async () => {
      return await db
        .select({
          id: assignments.id,
          access_code: assignments.access_code,
          title: assignments.title,
          description: assignments.description,
          subject_code: assignments.subject_code,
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
        .where(
          sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`
        )
        .limit(1);
    });

    let asg = rows[0] || null;

    if (!asg) {
      // Fallback check by raw access_code match
      const fallbackRows = await withDbRetry(async () => {
        return await db
          .select({
            id: assignments.id,
            access_code: assignments.access_code,
            title: assignments.title,
            description: assignments.description,
            subject_code: assignments.subject_code,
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

      if (fallbackRows.length > 0) {
        asg = fallbackRows[0];
      }
    }

    if (!asg) {
      return NextResponse.json({ error: "Assignment not found. Please verify the URL link." }, { status: 404 });
    }

    // For students, strictly verify cohort enrollment and return only their own identity + submission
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

    // Teachers/admins: fetch enrolled students for preview/autocomplete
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
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load assignment details.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ code: string }> | { code: string } }
) {
  try {
    const resolved = await params;
    const cleanCode = resolved?.code ? decodeURIComponent(resolved.code).trim().toUpperCase() : "";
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

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ code: string }> | { code: string } }
) {
  try {
    const resolved = await params;
    const cleanCode = resolved?.code ? decodeURIComponent(resolved.code).trim().toUpperCase() : "";
    if (!cleanCode) {
      return NextResponse.json({ error: "Assignment code is required." }, { status: 400 });
    }

    const existing = await withDbRetry(async () => {
      return await db
        .select({ id: assignments.id })
        .from(assignments)
        .where(sql`UPPER(TRIM(${assignments.access_code})) = ${cleanCode}`)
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
