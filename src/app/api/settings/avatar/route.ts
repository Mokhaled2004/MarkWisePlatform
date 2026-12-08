import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) userId = payload.sub;
    }

    const rows = await withDbRetry(async () => {
      if (userId) return await db.select().from(users).where(eq(users.id, userId)).limit(1);
      return await db.select().from(users).limit(1);
    });
    const user = rows[0];
    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
    }

    const ext = path.extname(file.name || "").toLowerCase() || ".png";
    const allowed = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
    if (!allowed.has(ext)) {
      return NextResponse.json(
        { error: "Unsupported image format. Use PNG, JPG, WEBP, or GIF." },
        { status: 400 }
      );
    }

    const uploadsDir = path.join(process.cwd(), "public", "avatars", "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });

    const safeUserSlug = user.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `${safeUserSlug}_${Date.now()}${ext}`;
    const dest = path.join(uploadsDir, filename);

    const bytes = await file.arrayBuffer();
    await fs.writeFile(dest, Buffer.from(bytes));

    const avatarUrl = `/avatars/uploads/${filename}`;
    await withDbRetry(async () => {
      await db
        .update(users)
        .set({ avatar_url: avatarUrl, updated_at: new Date() })
        .where(eq(users.id, user.id));
    });

    return NextResponse.json({ avatar_url: avatarUrl, filename });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to upload avatar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
