import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hasUsableBoundaries, type GradeBoundaries } from "@/lib/grade-boundaries";

export async function fetchPaperGradeBoundaries(
  paperId?: string | null
): Promise<GradeBoundaries | null> {
  if (!paperId) return null;
  try {
    const res = await db.execute(
      sql`SELECT grade_boundaries FROM exam_papers WHERE id = ${paperId} LIMIT 1`
    );
    const rows = Array.isArray(res) ? res : (res as { rows?: Array<Record<string, unknown>> })?.rows || [];
    const raw = rows[0]?.grade_boundaries;
    return hasUsableBoundaries(raw) ? raw : null;
  } catch {
    return null;
  }
}
