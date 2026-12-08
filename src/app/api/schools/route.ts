import { NextResponse } from "next/server";
import { eq, asc } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { schools } from "@/lib/db/schema";

export async function GET() {
  try {
    const rows = await withDbRetry(async () => {
      return await db
        .select({
          id: schools.id,
          name: schools.name,
          city: schools.city,
          country: schools.country,
        })
        .from(schools)
        .where(eq(schools.is_active, true))
        .orderBy(asc(schools.name));
    });

    return NextResponse.json({ schools: rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load schools.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
