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

export async function fetchCohortGradingScale(
  cohortId?: string | null
): Promise<string | null> {
  if (!cohortId) return null;
  try {
    const res = await db.execute(
      sql`SELECT grading_scale FROM teacher_cohorts WHERE id = ${cohortId} LIMIT 1`
    );
    const rows = Array.isArray(res) ? res : (res as { rows?: Array<Record<string, unknown>> })?.rows || [];
    const raw = rows[0]?.grading_scale;
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export async function fetchGradingScaleByAssignmentId(
  assignmentId?: string | null
): Promise<string | null> {
  if (!assignmentId) return null;
  try {
    const res = await db.execute(
      sql`
        SELECT c.grading_scale
        FROM assignments a
        JOIN teacher_cohorts c ON c.id = a.cohort_id
        WHERE a.id = ${assignmentId}
        LIMIT 1
      `
    );
    const rows = Array.isArray(res) ? res : (res as { rows?: Array<Record<string, unknown>> })?.rows || [];
    const raw = rows[0]?.grading_scale;
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}
