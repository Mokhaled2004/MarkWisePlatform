import crypto from "node:crypto";
import * as webpush from "web-push";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { notifications, pushSubscriptions } from "@/lib/db/schema";

let tableEnsured = false;
let vapidConfigured = false;

export function getVapidPublicKey(): string {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || "";
}

function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const publicKey = getVapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY || "";
  const subject = process.env.VAPID_SUBJECT || "mailto:alerts@markwise.app";

  if (!publicKey || !privateKey) {
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function ensurePushSubscriptionsTable(): Promise<void> {
  if (tableEnsured) return;
  await withDbRetry(async () => {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "push_subscriptions" (
        "id" varchar(100) PRIMARY KEY,
        "user_id" varchar(100) NOT NULL,
        "endpoint" text NOT NULL,
        "p256dh" text NOT NULL,
        "auth" text NOT NULL,
        "expires_at" timestamp,
        "created_at" timestamp DEFAULT now() NOT NULL,
        "updated_at" timestamp DEFAULT now() NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_user_endpoint_idx"
      ON "push_subscriptions" ("user_id", "endpoint")
    `);
  });
  tableEnsured = true;
}

export interface SendUserNotificationInput {
  userId: string;
  title: string;
  message: string;
  type?: string;
  link?: string | null;
}

/**
 * Persists a notification row in Neon and dispatches a Web Push alert
 * to all active (non-expired) logged-in device subscriptions for that user.
 */
export async function sendUserNotification({
  userId,
  title,
  message,
  type = "info",
  link = null,
}: SendUserNotificationInput) {
  const notifId = `notif_${crypto.randomUUID()}`;

  const inserted = await withDbRetry(async () => {
    return await db
      .insert(notifications)
      .values({
        id: notifId,
        user_id: userId,
        title,
        message,
        type,
        link,
        is_read: false,
        created_at: new Date(),
      })
      .returning();
  });

  // Dispatch Web Push to all active logged-in devices (non-blocking if VAPID is unset)
  try {
    await dispatchWebPushToUser(userId, { title, message, link: link || "/dashboard", tag: notifId });
  } catch (err) {
    console.warn("[WebPush] Dispatch error:", err);
  }

  return inserted[0];
}

export async function dispatchWebPushToUser(
  userId: string,
  payload: { title: string; message: string; link?: string; tag?: string }
): Promise<void> {
  if (!ensureVapid()) return;
  await ensurePushSubscriptionsTable();

  const now = new Date();
  const subs = await withDbRetry(async () => {
    return await db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.user_id, userId),
          or(isNull(pushSubscriptions.expires_at), gt(pushSubscriptions.expires_at, now))
        )
      );
  });

  if (subs.length === 0) return;

  const body = JSON.stringify(payload);
  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
          { TTL: 86400 }
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await withDbRetry(() =>
            db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id))
          ).catch(() => {});
        } else {
          console.warn(`[WebPush] Failed delivery to ${sub.id}:`, statusCode || err);
        }
      }
    })
  );
}
