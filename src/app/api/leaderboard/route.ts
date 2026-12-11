import { NextResponse } from "next/server";
import { eq, and, ne } from "drizzle-orm";
import { neon } from "@neondatabase/serverless";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherStudentLinks, users, teacherCohorts } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import {
  DEFAULT_LEADERBOARD_RULES,
  type LeaderboardEntry,
  type LeaderboardRules,
} from "@/lib/leaderboard-types";

export { DEFAULT_LEADERBOARD_RULES, type LeaderboardEntry, type LeaderboardRules };

async function ensureRulesTable() {
  if (!process.env.DATABASE_URL) return null;
  const sql = neon(process.env.DATABASE_URL);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS leaderboard_rules (
      teacher_id VARCHAR(100) PRIMARY KEY,
      points_per_mark REAL NOT NULL DEFAULT 1,
      points_per_task INTEGER NOT NULL DEFAULT 15,
      high_score_bonus INTEGER NOT NULL DEFAULT 10,
      points_per_present INTEGER NOT NULL DEFAULT 10,
      points_per_late INTEGER NOT NULL DEFAULT 5,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  return sql;
}

async function getTeacherRules(teacherId: string): Promise<LeaderboardRules> {
  try {
    const sql = await ensureRulesTable();
    if (!sql) return DEFAULT_LEADERBOARD_RULES;
    const rows = (await sql.query(
      `SELECT points_per_mark, points_per_task, high_score_bonus, points_per_present, points_per_late
       FROM leaderboard_rules WHERE teacher_id = $1`,
      [teacherId]
    )) as LeaderboardRules[];
    if (rows.length > 0) {
      return {
        points_per_mark: Number(rows[0].points_per_mark) ?? 1,
        points_per_task: Number(rows[0].points_per_task) ?? 15,
        high_score_bonus: Number(rows[0].high_score_bonus) ?? 10,
        points_per_present: Number(rows[0].points_per_present) ?? 10,
        points_per_late: Number(rows[0].points_per_late) ?? 5,
      };
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_LEADERBOARD_RULES;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");

    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        userId = payload.sub;
        userRole = payload.role || "teacher";
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "Authentication required.", leaderboard: [] }, { status: 401 });
    }

    let rulesTeacherId = userRole !== "student" ? userId : "default-teacher";
    if (userRole === "student") {
      if (cohortId) {
        const cRow = await withDbRetry(() =>
          db
            .select({ teacher_id: teacherCohorts.teacher_id })
            .from(teacherCohorts)
            .where(eq(teacherCohorts.id, cohortId))
            .limit(1)
        );
        if (cRow[0]?.teacher_id) rulesTeacherId = cRow[0].teacher_id;
      } else if (userId) {
        const lRow = await withDbRetry(() =>
          db
            .select({ teacher_id: teacherStudentLinks.teacher_id })
            .from(teacherStudentLinks)
            .where(eq(teacherStudentLinks.student_id, userId))
            .limit(1)
        );
        if (lRow[0]?.teacher_id) rulesTeacherId = lRow[0].teacher_id;
      }
    }
    const rules = await getTeacherRules(rulesTeacherId);

    const map = new Map<
      string,
      {
        student_key: string;
        student_name: string;
        candidate_number?: string | null;
        cohort_name?: string | null;
        avatar_url?: string | null;
        marks_awarded: number;
        pct_sum: number;
        high_score_count: number;
        graded_tasks: number;
        present_count: number;
        late_count: number;
      }
    >();

    const normalizeKey = (name: string) => name.trim().toLowerCase();

    // 1. Seed registered students in teacher's cohorts (with real avatar_url if set)
    try {
      const cohortRows = await withDbRetry(async () => {
        if (userRole !== "student" && userId) {
          return await db
            .select()
            .from(teacherCohorts)
            .where(eq(teacherCohorts.teacher_id, userId));
        }
        return await db.select().from(teacherCohorts);
      });
      const cohortNameMap = new Map(cohortRows.map((c) => [c.id, c.name]));
      const allowedCohortIds = new Set(cohortRows.map((c) => c.id));

      const linked = await withDbRetry(async () => {
        return await db
          .select({
            cohortId: teacherStudentLinks.cohort_id,
            studentId: users.id,
            name: users.full_name,
            avatar_url: users.avatar_url,
          })
          .from(teacherStudentLinks)
          .innerJoin(users, eq(teacherStudentLinks.student_id, users.id));
      });

      for (const row of linked) {
        if (cohortId && row.cohortId !== cohortId) continue;
        if (!cohortId && allowedCohortIds.size > 0 && row.cohortId && !allowedCohortIds.has(row.cohortId)) {
          continue;
        }
        const key = normalizeKey(row.name);
        if (!map.has(key)) {
          map.set(key, {
            student_key: row.studentId,
            student_name: row.name,
            candidate_number: null,
            cohort_name: row.cohortId ? cohortNameMap.get(row.cohortId) || null : null,
            avatar_url: row.avatar_url || null,
            marks_awarded: 0,
            pct_sum: 0,
            high_score_count: 0,
            graded_tasks: 0,
            present_count: 0,
            late_count: 0,
          });
        }
      }
    } catch {
      // ignore if links query fails
    }

    // 2. Aggregate graded submissions
    const subRows = await withDbRetry(async () => {
      const conditions = [ne(studentSubmissions.submission_status, "PENDING_GRADING")];
      if (userRole !== "student" && userId) {
        conditions.push(eq(assignments.teacher_id, userId));
      }
      if (cohortId) {
        conditions.push(eq(assignments.cohort_id, cohortId));
      }
      return await db
        .select({
          student_name: studentSubmissions.student_name,
          candidate_number: studentSubmissions.candidate_number,
          awarded: studentSubmissions.total_marks_awarded,
          available: studentSubmissions.total_marks_available,
          percentage: studentSubmissions.percentage,
          cohort_name: teacherCohorts.name,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .where(and(...conditions));
    });

    for (const r of subRows) {
      const key = normalizeKey(r.student_name);
      const entry = map.get(key) || {
        student_key: key,
        student_name: r.student_name,
        candidate_number: r.candidate_number,
        cohort_name: r.cohort_name,
        avatar_url: null,
        marks_awarded: 0,
        pct_sum: 0,
        high_score_count: 0,
        graded_tasks: 0,
        present_count: 0,
        late_count: 0,
      };

      const awarded = Number(r.awarded) || 0;
      const available = Number(r.available) || 0;
      let pct = 0;
      if (r.percentage !== null && r.percentage !== undefined) {
        const p = parseFloat(String(r.percentage).replace("%", ""));
        if (!Number.isNaN(p)) pct = p;
      } else if (available > 0) {
        pct = (awarded / available) * 100;
      }

      entry.marks_awarded += awarded;
      entry.pct_sum += pct;
      if (pct >= 80) entry.high_score_count += 1;
      entry.graded_tasks += 1;
      if (!entry.candidate_number && r.candidate_number) entry.candidate_number = r.candidate_number;
      if (!entry.cohort_name && r.cohort_name) entry.cohort_name = r.cohort_name;
      map.set(key, entry);
    }

    // 3. Aggregate attendance points
    if (process.env.DATABASE_URL) {
      try {
        const sql = neon(process.env.DATABASE_URL);
        const attParams: unknown[] = [];
        const attConds: string[] = [];
        if (userRole !== "student" && userId) {
          attParams.push(userId);
          attConds.push(`teacher_id = $${attParams.length}`);
        }
        if (cohortId) {
          attParams.push(cohortId);
          attConds.push(`(cohort_id = $${attParams.length} OR cohort_id IS NULL)`);
        }
        const where = attConds.length > 0 ? `WHERE ${attConds.join(" AND ")}` : "";
        const attRows = (await sql.query(
          `SELECT student_name, status FROM attendance_records ${where}`,
          attParams
        )) as Array<{ student_name: string; status: string }>;

        for (const a of attRows) {
          const key = normalizeKey(a.student_name);
          const entry = map.get(key) || {
            student_key: key,
            student_name: a.student_name,
            candidate_number: null,
            cohort_name: null,
            avatar_url: null,
            marks_awarded: 0,
            pct_sum: 0,
            high_score_count: 0,
            graded_tasks: 0,
            present_count: 0,
            late_count: 0,
          };
          const st = (a.status || "").toUpperCase();
          if (st === "PRESENT") entry.present_count += 1;
          else if (st === "LATE") entry.late_count += 1;
          map.set(key, entry);
        }
      } catch {
        // attendance_records table may not exist yet
      }
    }

    // 4. Compute Points using Teacher's Custom Rules
    const leaderboard: LeaderboardEntry[] = Array.from(map.values())
      .map((e) => {
        const examPoints = Math.round(
          e.marks_awarded * rules.points_per_mark +
            e.graded_tasks * rules.points_per_task +
            e.high_score_count * rules.high_score_bonus
        );
        const attendancePoints =
          e.present_count * rules.points_per_present +
          e.late_count * rules.points_per_late;
        const averagePct =
          e.graded_tasks > 0 ? Math.round((e.pct_sum / e.graded_tasks) * 10) / 10 : 0;

        return {
          student_key: e.student_key,
          student_name: e.student_name,
          candidate_number: e.candidate_number,
          cohort_name: e.cohort_name,
          avatar_url: e.avatar_url,
          total_points: examPoints + attendancePoints,
          exam_points: examPoints,
          attendance_points: attendancePoints,
          graded_tasks: e.graded_tasks,
          average_pct: averagePct,
          present_count: e.present_count,
          late_count: e.late_count,
        };
      })
      .sort(
        (a, b) =>
          b.total_points - a.total_points ||
          b.average_pct - a.average_pct ||
          a.student_name.localeCompare(b.student_name)
      );

    return NextResponse.json({ leaderboard, rules });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load leaderboard.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) teacherId = payload.sub;
    }
    if (!teacherId) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await request.json();
    const rules: LeaderboardRules = {
      points_per_mark: Math.max(0, Number(body.points_per_mark ?? 1)),
      points_per_task: Math.max(0, Math.round(Number(body.points_per_task ?? 15))),
      high_score_bonus: Math.max(0, Math.round(Number(body.high_score_bonus ?? 10))),
      points_per_present: Math.max(0, Math.round(Number(body.points_per_present ?? 10))),
      points_per_late: Math.max(0, Math.round(Number(body.points_per_late ?? 5))),
    };

    const sql = await ensureRulesTable();
    if (!sql) {
      return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 500 });
    }

    await sql.query(
      `INSERT INTO leaderboard_rules
        (teacher_id, points_per_mark, points_per_task, high_score_bonus, points_per_present, points_per_late, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (teacher_id) DO UPDATE SET
         points_per_mark = EXCLUDED.points_per_mark,
         points_per_task = EXCLUDED.points_per_task,
         high_score_bonus = EXCLUDED.high_score_bonus,
         points_per_present = EXCLUDED.points_per_present,
         points_per_late = EXCLUDED.points_per_late,
         updated_at = NOW()`,
      [
        teacherId,
        rules.points_per_mark,
        rules.points_per_task,
        rules.high_score_bonus,
        rules.points_per_present,
        rules.points_per_late,
      ]
    );

    return NextResponse.json({ success: true, rules });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save point rules.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
