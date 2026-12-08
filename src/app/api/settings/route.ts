import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { eq, and, ne } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { verifyToken, toPublicUser } from "@/lib/server/auth-db";

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"]);

async function listDefaultAvatars(): Promise<Array<{ name: string; url: string }>> {
  const dir = path.join(process.cwd(), "public", "avatars");
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => ({ name: e.name, url: `/avatars/${e.name}` }));
  } catch {
    return [];
  }
}

async function resolveUser(request: Request) {
  const authHeader = request.headers.get("authorization");
  let userId: string | null = null;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
    if (payload?.sub) userId = payload.sub;
  }

  const rows = await withDbRetry(async () => {
    if (userId) {
      return await db.select().from(users).where(eq(users.id, userId)).limit(1);
    }
    return await db.select().from(users).limit(1);
  });

  return rows[0] || null;
}

export async function GET(request: Request) {
  try {
    const user = await resolveUser(request);
    const avatars = await listDefaultAvatars();

    if (!user) {
      return NextResponse.json({ user: null, avatars });
    }

    return NextResponse.json({
      user: toPublicUser(user),
      avatars,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await resolveUser(request);
    if (!user) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 });
    }

    const body = await request.json();
    const { full_name, email, phone_number, avatar_url, school_id, current_password, new_password } = body;

    const updates: Partial<typeof users.$inferInsert> = {
      updated_at: new Date(),
    };

    if (typeof full_name === "string" && full_name.trim()) {
      updates.full_name = full_name.trim();
    }

    if (typeof email === "string" && email.trim()) {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail !== (user.email || "").toLowerCase()) {
        const existing = await withDbRetry(async () => {
          return await db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.email, normalizedEmail), ne(users.id, user.id)))
            .limit(1);
        });
        if (existing.length > 0) {
          return NextResponse.json(
            { error: "That email address is already in use by another account." },
            { status: 409 }
          );
        }
        updates.email = normalizedEmail;
      }
    }

    if (phone_number !== undefined) {
      updates.phone_number = phone_number ? String(phone_number).trim() : null;
    }

    if (avatar_url !== undefined) {
      updates.avatar_url = avatar_url ? String(avatar_url).trim() : null;
    }

    if (school_id !== undefined) {
      updates.school_id = school_id ? String(school_id).trim() : null;
    }

    if (typeof new_password === "string" && new_password.length > 0) {
      if (new_password.length < 6) {
        return NextResponse.json(
          { error: "New password must be at least 6 characters." },
          { status: 400 }
        );
      }
      if (user.hashed_password && current_password) {
        const ok = await bcrypt.compare(current_password, user.hashed_password);
        if (!ok) {
          return NextResponse.json(
            { error: "Current password is incorrect." },
            { status: 400 }
          );
        }
      }
      updates.hashed_password = await bcrypt.hash(new_password, 12);
    }

    const updated = await withDbRetry(async () => {
      return await db
        .update(users)
        .set(updates)
        .where(eq(users.id, user.id))
        .returning();
    });

    return NextResponse.json({ user: toPublicUser(updated[0]) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
