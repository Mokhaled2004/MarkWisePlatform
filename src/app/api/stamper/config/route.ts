import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

async function ensureStampColumn() {
  await withDbRetry(async () => {
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS stamp_config json`);
  });
}

function getUserIdFromRequest(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
  return payload?.sub || null;
}

export async function GET(request: Request) {
  try {
    const userId = getUserIdFromRequest(request);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureStampColumn();
    const rows = await withDbRetry(async () => {
      return await db
        .select({ stamp_config: users.stamp_config })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
    });

    return NextResponse.json({ config: rows[0]?.stamp_config || null });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load stamp config";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const userId = getUserIdFromRequest(request);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const config = body?.config;
    if (!config || typeof config !== "object") {
      return NextResponse.json({ error: "Invalid stamp config" }, { status: 400 });
    }

    await ensureStampColumn();
    await withDbRetry(async () => {
      await db
        .update(users)
        .set({ stamp_config: config, updated_at: new Date() })
        .where(eq(users.id, userId));
    });

    return NextResponse.json({ success: true, config });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save stamp config";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
