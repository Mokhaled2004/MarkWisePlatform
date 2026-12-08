import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return NextResponse.json({ subjects: [], error: "DATABASE_URL is not configured." }, { status: 500 });
    }
    const sql = neon(dbUrl);

    const [subRows, paperRows] = await Promise.all([
      sql`SELECT code, name, board, qualification FROM curriculum_subjects ORDER BY code ASC`.catch(
        () => []
      ),
      sql`SELECT DISTINCT unit_code, subject_code, subject_title, board, qualification FROM exam_papers ORDER BY unit_code ASC`.catch(
        () => []
      ),
    ]);

    const byCode = new Map<
      string,
      { code: string; name: string; board: string; qualification: string }
    >();

    for (const s of subRows as Array<Record<string, unknown>>) {
      const code = String(s.code || "").trim().toUpperCase();
      if (!code) continue;
      byCode.set(code, {
        code,
        name: String(s.name || code),
        board: String(s.board || ""),
        qualification: String(s.qualification || ""),
      });
    }

    for (const p of paperRows as Array<Record<string, unknown>>) {
      const code = String(p.unit_code || p.subject_code || "").trim().toUpperCase();
      if (!code || byCode.has(code)) continue;
      byCode.set(code, {
        code,
        name: String(p.subject_title || code),
        board: String(p.board || ""),
        qualification: String(p.qualification || ""),
      });
    }

    const subjects = Array.from(byCode.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
    return NextResponse.json({ subjects });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load subjects.";
    return NextResponse.json({ subjects: [], error: message }, { status: 500 });
  }
}
