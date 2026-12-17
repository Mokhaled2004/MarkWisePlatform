import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const subjectFilter = searchParams.get("subject_code")?.trim().toUpperCase() || "";
  const unitCodesRaw = searchParams.get("unit_codes")?.trim() || "";
  const unitFilterSet = new Set(
    unitCodesRaw
      .split(",")
      .map((u) => u.trim().toUpperCase())
      .filter(Boolean)
  );

  const matchesSubject = (paperSubject?: string) => {
    if (!subjectFilter) return true;
    const pSub = (paperSubject || "").trim().toUpperCase();
    return pSub === subjectFilter || subjectFilter.includes(pSub) || pSub.includes(subjectFilter);
  };

  const matchesUnit = (paperUnit?: string, paperSubject?: string) => {
    if (unitFilterSet.size === 0) return true;
    const u = (paperUnit || paperSubject || "").trim().toUpperCase();
    return unitFilterSet.has(u);
  };

  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return NextResponse.json({ papers: [], connected: false, error: "DATABASE_URL is not configured." }, { status: 500 });
    }
    const sql = neon(dbUrl);
    const rows = await sql.query(`
      SELECT
        ep.id,
        ep.board,
        ep.qualification,
        ep.subject_code,
        ep.unit_code,
        cu.short_label AS unit_label,
        ep.subject_title,
        ep.paper_number,
        ep.session,
        ep.variant,
        ep.year,
        ep.total_marks,
        ep.duration_minutes,
        ep.status,
        ep.grade_boundaries
      FROM exam_papers ep
      LEFT JOIN curriculum_units cu
        ON UPPER(cu.unit_code) = UPPER(COALESCE(ep.unit_code, ep.subject_code))
       AND UPPER(cu.subject_code) = UPPER(ep.subject_code)
      WHERE UPPER(COALESCE(ep.status, '')) = 'PUBLISHED'
      ORDER BY ep.year DESC, ep.session DESC
    `);
    const papers = rows.filter(
      (p: any) =>
        (matchesSubject(p.subject_code) || matchesSubject(p.unit_code)) &&
        matchesUnit(p.unit_code, p.subject_code)
    );
    return NextResponse.json({ papers, connected: true, source: "neon_db" });
  } catch {
    return NextResponse.json({ papers: [], connected: false });
  }
}
