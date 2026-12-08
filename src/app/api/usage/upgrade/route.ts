import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { db, withDbRetry } from "@/lib/db";
import { plans, subscriptions, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const planId = String(body.plan_id || "").trim();
    if (!planId) {
      return NextResponse.json({ error: "plan_id is required." }, { status: 400 });
    }

    const planRows = await withDbRetry(() =>
      db.select().from(plans).where(eq(plans.id, planId)).limit(1)
    );
    const targetPlan = planRows[0];
    if (!targetPlan) {
      return NextResponse.json({ error: `Plan "${planId}" not found.` }, { status: 404 });
    }

    let userId: string | null = null;
    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) userId = payload.sub;
    }
    if (!userId) {
      const subRows = await withDbRetry(() =>
        db.select({ user_id: subscriptions.user_id }).from(subscriptions).limit(1)
      );
      userId = subRows[0]?.user_id || null;
    }
    if (!userId) {
      const teacherRows = await withDbRetry(() =>
        db.select({ id: users.id }).from(users).where(eq(users.role, "teacher")).limit(1)
      );
      userId = teacherRows[0]?.id || null;
    }
    if (!userId) {
      return NextResponse.json({ error: "No authenticated user found." }, { status: 401 });
    }

    const existing = (
      await withDbRetry(() =>
        db.select().from(subscriptions).where(eq(subscriptions.user_id, userId!)).limit(1)
      )
    )[0];

    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const currentUsed = existing?.papers_used ?? 0;

    if (existing) {
      await withDbRetry(() =>
        db
          .update(subscriptions)
          .set({
            plan_id: targetPlan.id,
            status: "active",
            papers_limit: targetPlan.papers_limit,
            period_start: now,
            period_end: periodEnd,
            updated_at: now,
          })
          .where(eq(subscriptions.id, existing.id))
      );
    } else {
      await withDbRetry(() =>
        db.insert(subscriptions).values({
          id: `sub_${crypto.randomUUID().slice(0, 12)}`,
          user_id: userId!,
          plan_id: targetPlan.id,
          status: "active",
          papers_limit: targetPlan.papers_limit,
          papers_used: 0,
          period_start: now,
          period_end: periodEnd,
        })
      );
    }

    const papersRemaining = Math.max(0, targetPlan.papers_limit - currentUsed);

    return NextResponse.json({
      success: true,
      plan: targetPlan.name,
      plan_id: targetPlan.id,
      credits_added: targetPlan.papers_limit,
      papers_remaining: papersRemaining,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Plan upgrade failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
