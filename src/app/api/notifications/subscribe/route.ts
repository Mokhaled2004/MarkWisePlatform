import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { ensurePushSubscriptionsTable, getVapidPublicKey } from "@/lib/server/push";

function resolveAuthSession(request: Request, fallbackUserId?: string | null) {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "").trim();
    const payload = verifyToken(token);
    if (payload?.sub) {
      const exp = (payload as { exp?: number }).exp;
      const expiresAt = typeof exp === "number" ? new Date(exp * 1000) : null;
      return { userId: String(payload.sub), expiresAt };
    }
  }
  if (fallbackUserId) {
    return { userId: String(fallbackUserId), expiresAt: null };
  }
  return null;
}

export async function GET() {
  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    configured: Boolean(publicKey && process.env.VAPID_PRIVATE_KEY),
    publicKey: publicKey || null,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { subscription, user_id } = body as {
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      user_id?: string;
    };

    const session = resolveAuthSession(request, user_id);
    if (!session?.userId) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const endpoint = subscription?.endpoint?.trim();
    const p256dh = subscription?.keys?.p256dh?.trim();
    const auth = subscription?.keys?.auth?.trim();

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: "Valid push subscription (endpoint + keys) is required." },
        { status: 400 }
      );
    }

    await ensurePushSubscriptionsTable();

    const existing = await withDbRetry(() =>
      db
        .select({ id: pushSubscriptions.id })
        .from(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.user_id, session.userId),
            eq(pushSubscriptions.endpoint, endpoint)
          )
        )
        .limit(1)
    );

    const now = new Date();
    if (existing.length > 0) {
      await withDbRetry(() =>
        db
          .update(pushSubscriptions)
          .set({
            p256dh,
            auth,
            expires_at: session.expiresAt,
            updated_at: now,
          })
          .where(eq(pushSubscriptions.id, existing[0].id))
      );
    } else {
      await withDbRetry(() =>
        db.insert(pushSubscriptions).values({
          id: `psub_${crypto.randomUUID()}`,
          user_id: session.userId,
          endpoint,
          p256dh,
          auth,
          expires_at: session.expiresAt,
          created_at: now,
          updated_at: now,
        })
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("POST /api/notifications/subscribe error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save push subscription" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { endpoint, user_id } = body as { endpoint?: string; user_id?: string };
    const session = resolveAuthSession(request, user_id);
    if (!session?.userId) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    await ensurePushSubscriptionsTable();

    if (endpoint) {
      await withDbRetry(() =>
        db
          .delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.user_id, session.userId),
              eq(pushSubscriptions.endpoint, endpoint)
            )
          )
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("DELETE /api/notifications/subscribe error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove push subscription" },
      { status: 500 }
    );
  }
}
