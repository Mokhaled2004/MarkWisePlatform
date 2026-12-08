import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments } from "@/lib/db/schema";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const { paper_id, clear_cache } = body;

    const existing = await withDbRetry(async () => {
      return await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, id))
        .limit(1);
    });

    if (existing.length === 0) {
      return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    }

    const updateFields: Partial<typeof assignments.$inferInsert> = {};
    if (paper_id !== undefined) {
      updateFields.paper_id = paper_id || null;
    }
    if (clear_cache) {
      updateFields.question_map = null;
    }

    const updated = await withDbRetry(async () => {
      return await db
        .update(assignments)
        .set(updateFields)
        .where(eq(assignments.id, id))
        .returning();
    });

    return NextResponse.json({ assignment: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update assignment mapping.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
