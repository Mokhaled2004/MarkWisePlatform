import { NextResponse } from "next/server";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, and } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users, teacherCohorts, teacherStudentLinks } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

interface BatchStudentInput {
  name: string;
  candidate_number?: string | null;
  email?: string | null;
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

    const body = await request.json();
    const { cohort_id, students, default_password = "changeme123" } = body;

    if (!cohort_id) {
      return NextResponse.json({ error: "cohort_id is required" }, { status: 400 });
    }

    if (!Array.isArray(students) || students.length === 0) {
      return NextResponse.json({ error: "No students provided to import" }, { status: 400 });
    }

    // Verify cohort exists
    const cohort = await withDbRetry(async () => {
      const res = await db.select().from(teacherCohorts).where(eq(teacherCohorts.id, cohort_id)).limit(1);
      return res[0] || null;
    });

    if (!cohort) {
      return NextResponse.json({ error: "Cohort not found" }, { status: 404 });
    }

    // Effective teacher ID
    const effectiveTeacherId = teacherId || cohort.teacher_id;

    // Hash default password once for the entire batch
    const hashedPassword = await bcrypt.hash(default_password, 10);

    const createdList = [];
    const errorsList = [];

    for (const item of students as BatchStudentInput[]) {
      const rawName = (item.name || "").trim();
      if (!rawName) continue;

      const candNo = (item.candidate_number || "").trim() || null;
      const slugName = rawName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ".")
        .replace(/\.+/g, ".")
        .replace(/^\.|\.$/g, "");

      // Generate unique student email if not provided
      let studentEmail = (item.email || "").trim().toLowerCase();
      if (!studentEmail) {
        const randHex = crypto.randomBytes(3).toString("hex");
        const candPrefix = candNo ? `${candNo.toLowerCase().replace(/[^a-z0-9]/g, "")}.` : "";
        studentEmail = `${candPrefix}${slugName}.${randHex}@student.markwise`;
      }

      try {
        // Check if user already exists with this email
        const existingUsers = await withDbRetry(async () => {
          return await db.select().from(users).where(eq(users.email, studentEmail)).limit(1);
        });

        let studentUser = existingUsers[0];

        if (!studentUser) {
          const newUserId = `usr_${crypto.randomUUID()}`;
          const inserted = await withDbRetry(async () => {
            return await db
              .insert(users)
              .values({
                id: newUserId,
                email: studentEmail,
                full_name: rawName,
                hashed_password: hashedPassword,
                auth_provider: "email",
                role: "student",
                class_name: cohort.name,
                candidate_number: candNo,
                credits: 250,
                last_credit_reset: new Date(),
                created_at: new Date(),
                updated_at: new Date(),
              })
              .returning();
          });
          studentUser = inserted[0];
        }

        // Link to cohort if not already linked
        const existingLink = await withDbRetry(async () => {
          return await db
            .select()
            .from(teacherStudentLinks)
            .where(
              and(
                eq(teacherStudentLinks.cohort_id, cohort.id),
                eq(teacherStudentLinks.student_id, studentUser.id)
              )
            )
            .limit(1);
        });

        if (existingLink.length === 0) {
          await withDbRetry(async () => {
            return await db.insert(teacherStudentLinks).values({
              id: `link_${crypto.randomUUID()}`,
              cohort_id: cohort.id,
              teacher_id: effectiveTeacherId,
              student_id: studentUser.id,
              class_label: cohort.name,
              joined_at: new Date(),
            });
          });
        }

        createdList.push({
          id: studentUser.id,
          name: rawName,
          candidate_number: candNo,
          email: studentEmail,
          password: default_password,
        });
      } catch (err: unknown) {
        errorsList.push({
          name: rawName,
          error: err instanceof Error ? err.message : "Failed to import student",
        });
      }
    }

    return NextResponse.json({
      success: true,
      cohort_name: cohort.name,
      imported_count: createdList.length,
      students: createdList,
      errors: errorsList,
    });
  } catch (error: unknown) {
    console.error("POST /api/students/batch error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 }
    );
  }
}
