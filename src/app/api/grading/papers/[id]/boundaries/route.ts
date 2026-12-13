import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hasUsableBoundaries } from "@/lib/grade-boundaries";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const paperId = decodeURIComponent(id || "").trim();
    if (!paperId) {
      return NextResponse.json({ error: "paper id is required" }, { status: 400 });
    }

    const res = await db.execute(
      sql`SELECT id, unit_code, subject_title, session, year, variant, total_marks, grade_boundaries FROM exam_papers WHERE id = ${paperId} LIMIT 1`
    );
    const rows = Array.isArray(res)
      ? res
      : (res as { rows?: Array<Record<string, unknown>> })?.rows || [];

    if (rows.length === 0) {
      return NextResponse.json({ error: "Paper not found" }, { status: 404 });
    }

    const row = rows[0];
    const gb = hasUsableBoundaries(row.grade_boundaries) ? row.grade_boundaries : null;
    return NextResponse.json({
      paper_id: String(row.id),
      unit_code: row.unit_code ? String(row.unit_code) : null,
      subject_title: row.subject_title ? String(row.subject_title) : null,
      session: row.session ? String(row.session) : null,
      year: row.year ? Number(row.year) : null,
      variant: row.variant ? String(row.variant) : null,
      total_marks: Number(row.total_marks || (gb as any)?.max_mark || 75),
      grade_boundaries: gb,
    });
  } catch {
    return NextResponse.json({ error: "Failed to load grade boundaries" }, { status: 500 });
  }
}
