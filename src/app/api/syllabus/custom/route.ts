import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { verifyToken } from "@/lib/server/auth-db";
import { ensureSyllabusChapterFolder } from "@/lib/server/storage";
import { resolveTeacherCohortSlug } from "@/lib/server/cohort-paths";

async function ensureTable() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const sql = neon(process.env.DATABASE_URL);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS teacher_custom_chapters (
      id VARCHAR(100) PRIMARY KEY,
      teacher_id VARCHAR(100) NOT NULL,
      subject_code VARCHAR(50) NOT NULL,
      chapter_number VARCHAR(50) NOT NULL,
      chapter_title VARCHAR(255) NOT NULL,
      parent_unit_id VARCHAR(100) NOT NULL,
      parent_unit_number VARCHAR(50) NOT NULL,
      parent_unit_title VARCHAR(255) NOT NULL,
      selected_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes TEXT,
      order_index INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  return sql;
}

function getAuth(request: Request): { userId: string; role: string } {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
    if (payload?.sub) {
      return { userId: payload.sub, role: payload.role || "teacher" };
    }
  }
  return { userId: "default-teacher", role: "teacher" };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const subjectCode = (searchParams.get("subject_code") || "WST01").trim().toUpperCase();
    const unitCodesParam = (searchParams.get("unit_codes") || "").trim();
    const cohortId = (searchParams.get("cohort_id") || "").trim();
    const auth = getAuth(request);

    const sql = await ensureTable();

    let targetCodes: string[] = unitCodesParam
      .split(",")
      .map((u) => u.trim().toUpperCase())
      .filter(Boolean);

    if (targetCodes.length === 0) {
      const unitRows = (await sql
        .query(
          `SELECT unit_code FROM curriculum_units WHERE UPPER(subject_code) = $1 ORDER BY sort_order ASC`,
          [subjectCode]
        )
        .catch(() => [])) as Array<{ unit_code?: string }>;
      const fromUnits = unitRows
        .map((r) => String(r.unit_code || "").trim().toUpperCase())
        .filter(Boolean);
      targetCodes = Array.from(new Set([subjectCode, ...fromUnits]));
    }

    if (auth.role === "student") {
      const linkRows = (cohortId
        ? await sql.query(
            `SELECT DISTINCT teacher_id FROM teacher_student_links WHERE student_id = $1 AND cohort_id = $2`,
            [auth.userId, cohortId]
          )
        : await sql.query(
            `SELECT DISTINCT teacher_id FROM teacher_student_links WHERE student_id = $1`,
            [auth.userId]
          )) as Array<{ teacher_id: string }>;

      const teacherIds = linkRows.map((r) => r.teacher_id).filter(Boolean);
      if (teacherIds.length === 0) {
        return NextResponse.json({ chapters: [] });
      }

      const rows = await sql.query(
        `SELECT id, teacher_id, subject_code, chapter_number, chapter_title,
                parent_unit_id, parent_unit_number, parent_unit_title,
                selected_topics, resources, notes, order_index, created_at
         FROM teacher_custom_chapters
         WHERE teacher_id = ANY($1::text[]) AND UPPER(subject_code) = ANY($2::text[])
         ORDER BY order_index ASC, created_at ASC`,
        [teacherIds, targetCodes]
      );
      return NextResponse.json({ chapters: rows });
    }

    const rows = await sql.query(
      `SELECT id, teacher_id, subject_code, chapter_number, chapter_title,
              parent_unit_id, parent_unit_number, parent_unit_title,
              selected_topics, resources, notes, order_index, created_at
       FROM teacher_custom_chapters
       WHERE teacher_id = $1 AND UPPER(subject_code) = ANY($2::text[])
       ORDER BY order_index ASC, created_at ASC`,
      [auth.userId, targetCodes]
    );

    return NextResponse.json({ chapters: rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load custom chapters.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAuth(request);
    if (auth.role === "student") {
      return NextResponse.json({ error: "Students cannot modify syllabus chapters." }, { status: 403 });
    }
    const teacherId = auth.userId;
    const body = await request.json();

    const subjectCode = String(body.subject_code || "WST01").trim().toUpperCase();
    const chapterNumber = String(body.chapter_number || "").trim();
    const chapterTitle = String(body.chapter_title || "").trim();
    const parentUnitId = String(body.parent_unit_id || "").trim();
    const parentUnitNumber = String(body.parent_unit_number || "").trim();
    const parentUnitTitle = String(body.parent_unit_title || "").trim();
    const selectedTopics = Array.isArray(body.selected_topics) ? body.selected_topics : [];
    const resources = Array.isArray(body.resources) ? body.resources : [];
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!chapterNumber || !chapterTitle) {
      return NextResponse.json(
        { error: "Chapter number and chapter title are required." },
        { status: 400 }
      );
    }
    if (!parentUnitId || !parentUnitTitle) {
      return NextResponse.json(
        { error: "Please select the official parent unit for this chapter." },
        { status: 400 }
      );
    }

    const sql = await ensureTable();
    const countRows = (await sql.query(
      `SELECT COALESCE(MAX(order_index), -1)::int AS max_idx FROM teacher_custom_chapters WHERE teacher_id = $1 AND UPPER(subject_code) = $2`,
      [teacherId, subjectCode]
    )) as Array<{ max_idx: number }>;
    const nextOrder = (countRows[0]?.max_idx ?? -1) + 1;

    const id = `tch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const inserted = await sql.query(
      `INSERT INTO teacher_custom_chapters
        (id, teacher_id, subject_code, chapter_number, chapter_title, parent_unit_id, parent_unit_number, parent_unit_title, selected_topics, resources, notes, order_index)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::json, $11, $12)
       RETURNING *`,
      [
        id,
        teacherId,
        subjectCode,
        chapterNumber,
        chapterTitle,
        parentUnitId,
        parentUnitNumber || "Unit",
        parentUnitTitle,
        JSON.stringify(selectedTopics),
        JSON.stringify(resources),
        notes,
        nextOrder,
      ]
    );

    try {
      const cohortSlug = await resolveTeacherCohortSlug(teacherId, subjectCode);
      await ensureSyllabusChapterFolder({
        cohortSlug,
        subjectCode,
        chapterId: id,
        chapterTitle,
      });
    } catch (fsErr) {
      console.warn("Could not pre-create syllabus chapter folder:", fsErr);
    }

    return NextResponse.json({ chapter: inserted[0] }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create custom chapter.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = getAuth(request);
    if (auth.role === "student") {
      return NextResponse.json({ error: "Students cannot modify syllabus chapters." }, { status: 403 });
    }
    const teacherId = auth.userId;
    const body = await request.json();

    const id = String(body.id || "").trim();
    const chapterNumber = String(body.chapter_number || "").trim();
    const chapterTitle = String(body.chapter_title || "").trim();
    const parentUnitId = String(body.parent_unit_id || "").trim();
    const parentUnitNumber = String(body.parent_unit_number || "").trim();
    const parentUnitTitle = String(body.parent_unit_title || "").trim();
    const selectedTopics = Array.isArray(body.selected_topics) ? body.selected_topics : [];
    const resources = Array.isArray(body.resources) ? body.resources : [];
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!id || !chapterNumber || !chapterTitle || !parentUnitId || !parentUnitTitle) {
      return NextResponse.json(
        { error: "id, chapter number, title, and official parent unit are required." },
        { status: 400 }
      );
    }

    const sql = await ensureTable();
    const updated = await sql.query(
      `UPDATE teacher_custom_chapters
       SET chapter_number = $1,
           chapter_title = $2,
           parent_unit_id = $3,
           parent_unit_number = $4,
           parent_unit_title = $5,
           selected_topics = $6::jsonb,
           resources = $7::json,
           notes = $8
       WHERE id = $9 AND teacher_id = $10
       RETURNING *`,
      [
        chapterNumber,
        chapterTitle,
        parentUnitId,
        parentUnitNumber || "Unit",
        parentUnitTitle,
        JSON.stringify(selectedTopics),
        JSON.stringify(resources),
        notes,
        id,
        teacherId,
      ]
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: "Custom chapter not found." }, { status: 404 });
    }

    return NextResponse.json({ chapter: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update custom chapter.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Chapter id is required." }, { status: 400 });
    }
    const auth = getAuth(request);
    if (auth.role === "student") {
      return NextResponse.json({ error: "Students cannot modify syllabus chapters." }, { status: 403 });
    }
    const teacherId = auth.userId;
    const sql = await ensureTable();
    await sql.query(
      `DELETE FROM teacher_custom_chapters WHERE id = $1 AND teacher_id = $2`,
      [id, teacherId]
    );
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete custom chapter.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
