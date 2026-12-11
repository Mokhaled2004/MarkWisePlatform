import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentActiveStudentIds } from "@/lib/server/parent-scope";

async function ensureTable() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const sql = neon(process.env.DATABASE_URL);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id VARCHAR(120) PRIMARY KEY,
      teacher_id VARCHAR(100) NOT NULL,
      cohort_id VARCHAR(100),
      attendance_date VARCHAR(20) NOT NULL,
      student_key VARCHAR(150) NOT NULL,
      student_name VARCHAR(255) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'PRESENT',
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
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { userId: teacherId, role } = auth;
    const { searchParams } = new URL(request.url);
    const date = (searchParams.get("date") || "").trim();
    const cohortId = searchParams.get("cohort_id");

    const sql = await ensureTable();

    if (role === "student" || role === "parent") {
      let targetStudentKeys: string[] = [teacherId];
      if (role === "parent") {
        targetStudentKeys = await getParentActiveStudentIds(teacherId);
        if (targetStudentKeys.length === 0) {
          return NextResponse.json({
            records: [],
            summary: {
              total_sessions: 0,
              present_count: 0,
              late_count: 0,
              absent_count: 0,
              attendance_rate: 0,
              punctuality_rate: 0,
              current_streak: 0,
              longest_streak: 0,
            },
            monthly_breakdown: [],
          });
        }
      }

      const params: unknown[] = [targetStudentKeys];
      let where = `ar.student_key = ANY($1::text[])`;
      if (cohortId) {
        params.push(cohortId);
        where += ` AND ar.cohort_id = $${params.length}`;
      }

      const studentRecords = (await sql.query(
        `SELECT ar.id, ar.cohort_id, tc.name AS cohort_name, tc.subject_code,
                ar.attendance_date, ar.status, ar.updated_at
         FROM attendance_records ar
         LEFT JOIN teacher_cohorts tc ON tc.id = ar.cohort_id
         WHERE ${where}
         ORDER BY ar.attendance_date DESC, ar.updated_at DESC`,
        params
      )) as Array<{
        id: string;
        cohort_id: string | null;
        cohort_name: string | null;
        subject_code: string | null;
        attendance_date: string;
        status: string;
        updated_at: string;
      }>;

      let presentCount = 0;
      let lateCount = 0;
      let absentCount = 0;
      const monthlyMap = new Map<
        string,
        { month: string; total: number; present: number; late: number; absent: number }
      >();

      for (const r of studentRecords) {
        const st = (r.status || "").toUpperCase();
        if (st === "PRESENT") presentCount++;
        else if (st === "LATE") lateCount++;
        else if (st === "ABSENT") absentCount++;

        const monthKey = (r.attendance_date || "").slice(0, 7) || "Unknown";
        const m = monthlyMap.get(monthKey) || {
          month: monthKey,
          total: 0,
          present: 0,
          late: 0,
          absent: 0,
        };
        m.total++;
        if (st === "PRESENT") m.present++;
        else if (st === "LATE") m.late++;
        else if (st === "ABSENT") m.absent++;
        monthlyMap.set(monthKey, m);
      }

      // Compute current & longest streak (Present or Late counts as attended)
      const chronological = [...studentRecords].sort((a, b) =>
        a.attendance_date.localeCompare(b.attendance_date)
      );
      let longestStreak = 0;
      let running = 0;
      for (const r of chronological) {
        const st = (r.status || "").toUpperCase();
        if (st === "PRESENT" || st === "LATE") {
          running++;
          if (running > longestStreak) longestStreak = running;
        } else {
          running = 0;
        }
      }
      let currentStreak = 0;
      for (let i = chronological.length - 1; i >= 0; i--) {
        const st = (chronological[i].status || "").toUpperCase();
        if (st === "PRESENT" || st === "LATE") currentStreak++;
        else break;
      }

      const totalSessions = studentRecords.length;
      const attendedCount = presentCount + lateCount;
      const attendanceRate =
        totalSessions > 0 ? Math.round((attendedCount / totalSessions) * 100) : 0;
      const punctualityRate =
        attendedCount > 0 ? Math.round((presentCount / attendedCount) * 100) : 0;

      return NextResponse.json({
        records: studentRecords,
        summary: {
          total_sessions: totalSessions,
          present_count: presentCount,
          late_count: lateCount,
          absent_count: absentCount,
          attendance_rate: attendanceRate,
          punctuality_rate: punctualityRate,
          current_streak: currentStreak,
          longest_streak: longestStreak,
        },
        monthly_breakdown: Array.from(monthlyMap.values()).sort((a, b) =>
          b.month.localeCompare(a.month)
        ),
      });
    }

    const params: unknown[] = [teacherId];
    let where = "teacher_id = $1";
    if (date) {
      params.push(date);
      where += ` AND attendance_date = $${params.length}`;
    }
    if (cohortId) {
      params.push(cohortId);
      where += ` AND (cohort_id = $${params.length} OR cohort_id IS NULL)`;
    }

    const records = await sql.query(
      `SELECT id, teacher_id, cohort_id, attendance_date, student_key, student_name, status, updated_at
       FROM attendance_records
       WHERE ${where}
       ORDER BY student_name ASC`,
      params
    );

    const recentDatesRows = (await sql.query(
      `SELECT attendance_date, COUNT(*)::int AS total,
              SUM(CASE WHEN status = 'PRESENT' THEN 1 ELSE 0 END)::int AS present_count
       FROM attendance_records
       WHERE teacher_id = $1
       GROUP BY attendance_date
       ORDER BY attendance_date DESC
       LIMIT 7`,
      [teacherId]
    )) as Array<{ attendance_date: string; total: number; present_count: number }>;

    return NextResponse.json({ records, recent_dates: recentDatesRows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load attendance.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAuthInfo(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { userId: teacherId, role } = auth;
    if (role === "student") {
      return NextResponse.json({ error: "Students cannot modify attendance." }, { status: 403 });
    }
    const body = await request.json();

    const date = String(body.date || "").trim();
    const cohortId = body.cohort_id ? String(body.cohort_id).trim() : null;
    const entries: Array<{ student_key: string; student_name: string; status: string }> =
      Array.isArray(body.entries) ? body.entries : [];

    if (!date) {
      return NextResponse.json({ error: "Attendance date is required." }, { status: 400 });
    }
    if (entries.length === 0) {
      return NextResponse.json({ error: "No student entries provided." }, { status: 400 });
    }

    const sql = await ensureTable();

    for (const entry of entries) {
      const sKey = String(entry.student_key || entry.student_name).trim();
      const sName = String(entry.student_name || "Student").trim();
      const status = ["PRESENT", "ABSENT", "LATE"].includes(String(entry.status).toUpperCase())
        ? String(entry.status).toUpperCase()
        : "PRESENT";
      const rowId = `att_${teacherId}_${date}_${sKey}`.slice(0, 120);

      await sql.query(
        `INSERT INTO attendance_records
          (id, teacher_id, cohort_id, attendance_date, student_key, student_name, status, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           student_name = EXCLUDED.student_name,
           cohort_id = EXCLUDED.cohort_id,
           updated_at = NOW()`,
        [rowId, teacherId, cohortId, date, sKey, sName, status]
      );
    }

    return NextResponse.json({ success: true, count: entries.length, date });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save attendance.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
