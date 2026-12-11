import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentEnrolledScope } from "@/lib/server/parent-scope";

async function ensureTable() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const sql = neon(process.env.DATABASE_URL);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS class_sessions (
      id VARCHAR(100) PRIMARY KEY,
      teacher_id VARCHAR(100) NOT NULL,
      cohort_id VARCHAR(100),
      subject_code VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      chapter_id VARCHAR(100),
      chapter_label VARCHAR(255),
      scheduled_date VARCHAR(20) NOT NULL,
      start_time VARCHAR(10) NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      meeting_url TEXT,
      recording_url TEXT,
      status VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED',
      notes TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  return sql;
}

function getAuthInfo(request: Request): { userId: string; role: string } | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
    if (payload?.sub) {
      return { userId: payload.sub, role: payload.role || "teacher" };
    }
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const auth = getAuthInfo(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required.", sessions: [] }, { status: 401 });
    }
    const { userId, role } = auth;
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");
    const subjectCode = searchParams.get("subject_code");

    const sql = await ensureTable();

    if (role === "student" || role === "parent") {
      let enrolledCohortIds: string[] = [];
      let enrolledTeacherIds: string[] = [];
      let linkRows: Array<{ cohort_id: string | null; teacher_id: string }> = [];

      if (role === "parent") {
        const scope = await getParentEnrolledScope(userId);
        enrolledCohortIds = scope.cohortIds;
        enrolledTeacherIds = scope.teacherIds;
      } else {
        linkRows = (await sql.query(
          `SELECT DISTINCT cohort_id, teacher_id FROM teacher_student_links WHERE student_id = $1`,
          [userId]
        )) as Array<{ cohort_id: string | null; teacher_id: string }>;

        enrolledCohortIds = linkRows
          .map((r) => r.cohort_id)
          .filter((id): id is string => Boolean(id));
        enrolledTeacherIds = Array.from(
          new Set(linkRows.map((r) => r.teacher_id).filter(Boolean))
        );
      }

      if (enrolledCohortIds.length === 0 && enrolledTeacherIds.length === 0) {
        return NextResponse.json({ sessions: [] });
      }

      if (cohortId && !enrolledCohortIds.includes(cohortId)) {
        return NextResponse.json({ sessions: [] });
      }

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (cohortId) {
        const matchedTeacher = linkRows.find((r) => r.cohort_id === cohortId)?.teacher_id;
        params.push(cohortId);
        if (matchedTeacher) {
          params.push(matchedTeacher);
          conditions.push(`(cohort_id = $1 OR (cohort_id IS NULL AND teacher_id = $2))`);
        } else {
          conditions.push(`cohort_id = $1`);
        }
      } else {
        params.push(enrolledCohortIds);
        params.push(enrolledTeacherIds);
        conditions.push(
          `(cohort_id = ANY($1::text[]) OR (cohort_id IS NULL AND teacher_id = ANY($2::text[])))`
        );
      }

      if (subjectCode && cohortId) {
        params.push(subjectCode.trim().toUpperCase());
        conditions.push(`UPPER(subject_code) = $${params.length}`);
      }

      const rows = await sql.query(
        `SELECT id, teacher_id, cohort_id, subject_code, title, chapter_id, chapter_label,
                scheduled_date, start_time, duration_minutes, meeting_url, recording_url,
                status, notes, created_at, updated_at
         FROM class_sessions
         WHERE ${conditions.join(" AND ")}
         ORDER BY scheduled_date ASC, start_time ASC`,
        params
      );

      return NextResponse.json({ sessions: rows });
    }

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (role !== "student") {
      params.push(userId);
      conditions.push(`teacher_id = $${params.length}`);
    }
    if (cohortId) {
      params.push(cohortId);
      conditions.push(`(cohort_id = $${params.length} OR cohort_id IS NULL)`);
    }
    if (subjectCode) {
      params.push(subjectCode.trim().toUpperCase());
      conditions.push(`UPPER(subject_code) = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = await sql.query(
      `SELECT id, teacher_id, cohort_id, subject_code, title, chapter_id, chapter_label,
              scheduled_date, start_time, duration_minutes, meeting_url, recording_url,
              status, notes, created_at, updated_at
       FROM class_sessions
       ${whereClause}
       ORDER BY scheduled_date ASC, start_time ASC`,
      params
    );

    return NextResponse.json({ sessions: rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load sessions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAuthInfo(request);
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { userId, role } = auth;
    if (role === "student") {
      return NextResponse.json({ error: "Students cannot create sessions." }, { status: 403 });
    }
    const body = await request.json();

    const title = String(body.title || "").trim();
    const subjectCode = String(body.subject_code || "WST01").trim().toUpperCase();
    const cohortId = body.cohort_id ? String(body.cohort_id).trim() : null;
    const chapterId = body.chapter_id ? String(body.chapter_id).trim() : null;
    const chapterLabel = body.chapter_label ? String(body.chapter_label).trim() : null;
    const scheduledDate = String(body.scheduled_date || "").trim();
    const startTime = String(body.start_time || "16:00").trim();
    const durationMinutes = Number(body.duration_minutes) || 60;
    const meetingUrl = body.meeting_url ? String(body.meeting_url).trim() : null;
    const recordingUrl = body.recording_url ? String(body.recording_url).trim() : null;
    const status = recordingUrl ? "RECORDED" : String(body.status || "SCHEDULED").toUpperCase();
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!title || !scheduledDate) {
      return NextResponse.json(
        { error: "Session title and scheduled date are required." },
        { status: 400 }
      );
    }

    const sql = await ensureTable();
    const id = `ses_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const inserted = await sql.query(
      `INSERT INTO class_sessions
        (id, teacher_id, cohort_id, subject_code, title, chapter_id, chapter_label,
         scheduled_date, start_time, duration_minutes, meeting_url, recording_url, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [
        id,
        userId,
        cohortId,
        subjectCode,
        title,
        chapterId,
        chapterLabel,
        scheduledDate,
        startTime,
        durationMinutes,
        meetingUrl,
        recordingUrl,
        status,
        notes,
      ]
    );

    return NextResponse.json({ session: inserted[0] }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = getAuthInfo(request);
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { userId } = auth;
    const body = await request.json();

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Session id is required." }, { status: 400 });
    }

    const title = String(body.title || "").trim();
    const chapterId = body.chapter_id ? String(body.chapter_id).trim() : null;
    const chapterLabel = body.chapter_label ? String(body.chapter_label).trim() : null;
    const scheduledDate = String(body.scheduled_date || "").trim();
    const startTime = String(body.start_time || "16:00").trim();
    const durationMinutes = Number(body.duration_minutes) || 60;
    const meetingUrl = body.meeting_url ? String(body.meeting_url).trim() : null;
    const recordingUrl = body.recording_url ? String(body.recording_url).trim() : null;
    const status = recordingUrl
      ? "RECORDED"
      : String(body.status || "SCHEDULED").toUpperCase();
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!title || !scheduledDate) {
      return NextResponse.json(
        { error: "Session title and scheduled date are required." },
        { status: 400 }
      );
    }

    const sql = await ensureTable();
    const updated = await sql.query(
      `UPDATE class_sessions
       SET title = $1,
           chapter_id = $2,
           chapter_label = $3,
           scheduled_date = $4,
           start_time = $5,
           duration_minutes = $6,
           meeting_url = $7,
           recording_url = $8,
           status = $9,
           notes = $10,
           updated_at = NOW()
       WHERE id = $11 AND teacher_id = $12
       RETURNING *`,
      [
        title,
        chapterId,
        chapterLabel,
        scheduledDate,
        startTime,
        durationMinutes,
        meetingUrl,
        recordingUrl,
        status,
        notes,
        id,
        userId,
      ]
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    return NextResponse.json({ session: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Session id is required." }, { status: 400 });
    }
    const auth = getAuthInfo(request);
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { userId } = auth;
    const sql = await ensureTable();
    await sql.query(`DELETE FROM class_sessions WHERE id = $1 AND teacher_id = $2`, [id, userId]);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
