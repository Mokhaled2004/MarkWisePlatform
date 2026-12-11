import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq, desc, and } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { notifications } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let userId = searchParams.get("user_id");

    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim();
      const payload = verifyToken(token);
      if (payload?.sub) {
        userId = payload.sub;
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "Authentication required.", notifications: [] }, { status: 401 });
    }

    const rows = await withDbRetry(async () => {
      return await db
        .select()
        .from(notifications)
        .where(eq(notifications.user_id, userId!))
        .orderBy(desc(notifications.created_at))
        .limit(30);
    });

    return NextResponse.json({ notifications: rows });
  } catch (err: unknown) {
    console.error("GET /api/notifications error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notifications" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { user_id, title, message, type = "info", link = null } = body;

    if (!user_id || !title || !message) {
      return NextResponse.json(
        { error: "user_id, title, and message are required" },
        { status: 400 }
      );
    }

    const notifId = `notif_${crypto.randomUUID()}`;

    const inserted = await withDbRetry(async () => {
      return await db
        .insert(notifications)
        .values({
          id: notifId,
          user_id,
          title,
          message,
          type,
          link,
          is_read: false,
          created_at: new Date(),
        })
        .returning();
    });

    return NextResponse.json({ notification: inserted[0] });
  } catch (err: unknown) {
    console.error("POST /api/notifications error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create notification" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, is_read = true, user_id, mark_all = false } = body;

    if (mark_all && user_id) {
      await withDbRetry(async () => {
        return await db
          .update(notifications)
          .set({ is_read: true })
          .where(eq(notifications.user_id, user_id));
      });
      return NextResponse.json({ success: true, message: "All notifications marked as read." });
    }

    if (!id) {
      return NextResponse.json({ error: "Notification id is required" }, { status: 400 });
    }

    await withDbRetry(async () => {
      return await db
        .update(notifications)
        .set({ is_read })
        .where(eq(notifications.id, id));
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("PATCH /api/notifications error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notification" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Notification id is required" }, { status: 400 });
    }

    await withDbRetry(async () => {
      return await db.delete(notifications).where(eq(notifications.id, id));
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("DELETE /api/notifications error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete notification" },
      { status: 500 }
    );
  }
}
