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
    CREATE TABLE IF NOT EXISTS cohort_announcements (
      id VARCHAR(100) PRIMARY KEY,
      teacher_id VARCHAR(100) NOT NULL,
      cohort_id VARCHAR(100),
      subject_code VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
      event_date VARCHAR(20),
      event_time VARCHAR(10),
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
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
      return NextResponse.json({ error: "Authentication required.", announcements: [] }, { status: 401 });
    }
    const { userId, role } = auth;
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");

    const sql = await ensureTable();
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (role === "parent") {
      const scope = await getParentEnrolledScope(userId);
      if (scope.cohortIds.length === 0 && scope.teacherIds.length === 0) {
        return NextResponse.json({ announcements: [] });
      }
      params.push(scope.cohortIds);
      params.push(scope.teacherIds);
      conditions.push(
        `(cohort_id = ANY($1::text[]) OR (cohort_id IS NULL AND teacher_id = ANY($2::text[])))`
      );
    } else if (role !== "student") {
      params.push(userId);
      conditions.push(`teacher_id = $${params.length}`);
    }
    if (cohortId) {
      params.push(cohortId);
      conditions.push(`(cohort_id = $${params.length} OR cohort_id IS NULL)`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = await sql.query(
      `SELECT id, teacher_id, cohort_id, subject_code, title, message, priority,
              event_date, event_time, is_pinned, created_at, updated_at
       FROM cohort_announcements
       ${whereClause}
       ORDER BY is_pinned DESC, created_at DESC`,
      params
    );

    return NextResponse.json({ announcements: rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load announcements.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAuthInfo(request);
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { userId } = auth;
    const body = await request.json();

    const title = String(body.title || "").trim();
    const message = String(body.message || "").trim();
    const subjectCode = String(body.subject_code || "WST01").trim().toUpperCase();
    const cohortId = body.cohort_id ? String(body.cohort_id).trim() : null;
    const priority = ["NORMAL", "IMPORTANT", "URGENT"].includes(
      String(body.priority || "NORMAL").toUpperCase()
    )
      ? String(body.priority).toUpperCase()
      : "NORMAL";
    const eventDate = body.event_date ? String(body.event_date).trim() : null;
    const eventTime = eventDate && body.event_time ? String(body.event_time).trim() : null;
    const isPinned = Boolean(body.is_pinned);

    if (!title || !message) {
      return NextResponse.json(
        { error: "Title and message are required." },
        { status: 400 }
      );
    }

    const sql = await ensureTable();
    const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const inserted = await sql.query(
      `INSERT INTO cohort_announcements
        (id, teacher_id, cohort_id, subject_code, title, message, priority, event_date, event_time, is_pinned)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [id, userId, cohortId, subjectCode, title, message, priority, eventDate, eventTime, isPinned]
    );

    return NextResponse.json({ announcement: inserted[0] }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create announcement.";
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
      return NextResponse.json({ error: "Announcement id is required." }, { status: 400 });
    }

    const sql = await ensureTable();

    // Quick pin toggle support
    if (body.toggle_pin !== undefined) {
      const updated = await sql.query(
        `UPDATE cohort_announcements
         SET is_pinned = $1, updated_at = NOW()
         WHERE id = $2 AND teacher_id = $3
         RETURNING *`,
        [Boolean(body.toggle_pin), id, userId]
      );
      if (updated.length === 0) {
        return NextResponse.json({ error: "Announcement not found." }, { status: 404 });
      }
      return NextResponse.json({ announcement: updated[0] });
    }

    const title = String(body.title || "").trim();
    const message = String(body.message || "").trim();
    const priority = ["NORMAL", "IMPORTANT", "URGENT"].includes(
      String(body.priority || "NORMAL").toUpperCase()
    )
      ? String(body.priority).toUpperCase()
      : "NORMAL";
    const eventDate = body.event_date ? String(body.event_date).trim() : null;
    const eventTime = eventDate && body.event_time ? String(body.event_time).trim() : null;
    const isPinned = Boolean(body.is_pinned);

    if (!title || !message) {
      return NextResponse.json(
        { error: "Title and message are required." },
        { status: 400 }
      );
    }

    const updated = await sql.query(
      `UPDATE cohort_announcements
       SET title = $1,
           message = $2,
           priority = $3,
           event_date = $4,
           event_time = $5,
           is_pinned = $6,
           updated_at = NOW()
       WHERE id = $7 AND teacher_id = $8
       RETURNING *`,
      [title, message, priority, eventDate, eventTime, isPinned, id, userId]
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: "Announcement not found." }, { status: 404 });
    }

    return NextResponse.json({ announcement: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update announcement.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Announcement id is required." }, { status: 400 });
    }
    const auth = getAuthInfo(request);
    if (!auth) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { userId } = auth;
    const sql = await ensureTable();
    await sql.query(
      `DELETE FROM cohort_announcements WHERE id = $1 AND teacher_id = $2`,
      [id, userId]
    );
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete announcement.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
