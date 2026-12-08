import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq, and, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { teacherCohorts, teacherStudentLinks, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const payload = verifyToken(token);
    if (!payload?.sub) {
      return NextResponse.json({ detail: "Invalid or expired session." }, { status: 401 });
    }

    const studentId = payload.sub;
    const body = await request.json().catch(() => ({}));
    const rawCode = typeof body.class_code === "string" ? body.class_code.trim() : "";

    if (!rawCode) {
      return NextResponse.json({ detail: "Please enter a cohort join code." }, { status: 400 });
    }

    // 1. Find cohort by class_code (case-insensitive)
    const foundCohorts = await withDbRetry(async () => {
      return await db
        .select()
        .from(teacherCohorts)
        .where(
          and(
            sql`LOWER(${teacherCohorts.class_code}) = ${rawCode.toLowerCase()}`,
            eq(teacherCohorts.is_active, true)
          )
        )
        .limit(1);
    });

    const cohort = foundCohorts[0];
    if (!cohort) {
      return NextResponse.json(
        { detail: "No active cohort found with that code. Double-check with your teacher." },
        { status: 404 }
      );
    }

    // 2. Check if student is already linked to this cohort
    const existingLinks = await withDbRetry(async () => {
      return await db
        .select()
        .from(teacherStudentLinks)
        .where(
          and(
            eq(teacherStudentLinks.cohort_id, cohort.id),
            eq(teacherStudentLinks.student_id, studentId)
          )
        )
        .limit(1);
    });

    const alreadyJoined = existingLinks.length > 0;

    if (!alreadyJoined) {
      await withDbRetry(async () => {
        await db.insert(teacherStudentLinks).values({
          id: `link_${crypto.randomUUID()}`,
          cohort_id: cohort.id,
          teacher_id: cohort.teacher_id,
          student_id: studentId,
          class_label: cohort.name,
          joined_at: new Date(),
        });
      });

      // Set user's class_name if currently empty
      const userRows = await withDbRetry(async () => {
        return await db
          .select({ class_name: users.class_name })
          .from(users)
          .where(eq(users.id, studentId))
          .limit(1);
      });

      if (userRows[0] && !userRows[0].class_name) {
        await withDbRetry(async () => {
          await db
            .update(users)
            .set({ class_name: cohort.name, updated_at: new Date() })
            .where(eq(users.id, studentId));
        });
      }
    }

    // Count enrolled students
    const countRows = await withDbRetry(async () => {
      return await db
        .select({ count: sql<number>`count(*)` })
        .from(teacherStudentLinks)
        .where(eq(teacherStudentLinks.cohort_id, cohort.id));
    });

    return NextResponse.json({
      already_joined: alreadyJoined,
      cohort: {
        ...cohort,
        students_count: Number(countRows[0]?.count || 0),
        average_score: 0,
        pending_papers: 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to join cohort.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
