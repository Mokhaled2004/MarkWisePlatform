import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { mistakeResolutions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) userId = payload.sub;
    }

    const body = await request.json();
    const { mistake_id, conquered } = body;
    if (!mistake_id) {
      return NextResponse.json({ error: "mistake_id is required." }, { status: 400 });
    }

    await withDbRetry(async () => {
      if (conquered) {
        await db
          .insert(mistakeResolutions)
          .values({
            mistake_id: String(mistake_id),
            user_id: userId,
            status: "CONQUERED",
            updated_at: new Date(),
          })
          .onConflictDoUpdate({
            target: mistakeResolutions.mistake_id,
            set: { status: "CONQUERED", updated_at: new Date() },
          });
      } else {
        await db
          .delete(mistakeResolutions)
          .where(eq(mistakeResolutions.mistake_id, String(mistake_id)));
      }
    });

    return NextResponse.json({ success: true, mistake_id, conquered: Boolean(conquered) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save resolution.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
