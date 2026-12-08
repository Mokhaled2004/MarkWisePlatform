import { NextResponse } from "next/server";
import { eq, desc, asc } from "drizzle-orm";
import crypto from "node:crypto";
import { db, withDbRetry } from "@/lib/db";
import {
  plans,
  subscriptions,
  studentSubmissions,
  assignments,
  teacherCohorts,
  users,
} from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

async function resolveUserId(request: Request): Promise<string | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "").trim();
    const payload = verifyToken(token);
    if (payload?.sub) return payload.sub;
  }
  const subRows = await withDbRetry(() =>
    db.select({ user_id: subscriptions.user_id }).from(subscriptions).limit(1)
  );
  if (subRows[0]?.user_id) return subRows[0].user_id;

  const teacherRows = await withDbRetry(() =>
    db.select({ id: users.id }).from(users).where(eq(users.role, "teacher")).limit(1)
  );
  return teacherRows[0]?.id || null;
}

export async function GET(request: Request) {
  try {
    const userId = await resolveUserId(request);
    const allPlans = await withDbRetry(() =>
      db.select().from(plans).where(eq(plans.is_active, true)).orderBy(asc(plans.sort_order))
    );

    let activeSub = userId
      ? (
          await withDbRetry(() =>
            db.select().from(subscriptions).where(eq(subscriptions.user_id, userId)).limit(1)
          )
        )[0] || null
      : null;

    if (!activeSub && userId && allPlans.length > 0) {
      const starter = allPlans[0];
      const newSub = {
        id: `sub_${crypto.randomUUID().slice(0, 12)}`,
        user_id: userId,
        plan_id: starter.id,
        status: "active",
        papers_limit: starter.papers_limit,
        papers_used: 0,
      };
      await withDbRetry(() => db.insert(subscriptions).values(newSub));
      activeSub = {
        ...newSub,
        period_start: new Date(),
        period_end: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
    }

    const recentRows = await withDbRetry(() =>
      db
        .select({
          id: studentSubmissions.id,
          student_name: studentSubmissions.student_name,
          status: studentSubmissions.submission_status,
          created_at: studentSubmissions.created_at,
          report_data: studentSubmissions.report_data,
          asg_title: assignments.title,
          asg_type: assignments.type,
          asg_subject: assignments.subject_code,
          cohort_teacher: teacherCohorts.teacher_id,
        })
        .from(studentSubmissions)
        .leftJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .orderBy(desc(studentSubmissions.created_at))
        .limit(50)
    );

    const scopedRows = userId
      ? recentRows.filter((r) => !r.cohort_teacher || r.cohort_teacher === userId)
      : recentRows;

    const gradedRows = scopedRows.filter(
      (r) => r.status === "AI_GRADED" || r.status === "REVIEWED"
    );

    const by_type: Record<string, number> = {};
    for (const r of gradedRows) {
      const t = (r.asg_type || "pastpaper").toLowerCase();
      by_type[t] = (by_type[t] || 0) + 1;
    }

    const planLimit = activeSub?.papers_limit ?? allPlans[0]?.papers_limit ?? 3;
    const papersUsed = Math.max(activeSub?.papers_used ?? 0, gradedRows.length);
    const papersRemaining = Math.max(0, planLimit - papersUsed);
    const usagePct = planLimit > 0 ? Math.min(100, Math.round((papersUsed / planLimit) * 100)) : 0;

    const currentPlanObj =
      allPlans.find((p) => p.id === activeSub?.plan_id) || allPlans[0] || null;

    const alerts: Array<{ level: "critical" | "warning" | "ok"; title: string; message: string }> =
      [];
    if (usagePct >= 90) {
      alerts.push({
        level: "critical",
        title: "Quota Almost Exhausted",
        message: `You have used ${papersUsed} of ${planLimit} papers (${usagePct}%). Upgrade your plan to avoid grading interruptions.`,
      });
    } else if (usagePct >= 70) {
      alerts.push({
        level: "warning",
        title: "Approaching Plan Limit",
        message: `You have ${papersRemaining} paper${papersRemaining === 1 ? "" : "s"} remaining in your current billing cycle.`,
      });
    } else {
      alerts.push({
        level: "ok",
        title: "Healthy Quota",
        message: `${papersRemaining} paper${papersRemaining === 1 ? "" : "s"} remaining on ${currentPlanObj?.name || "your plan"}.`,
      });
    }

    const plansMap: Record<string, any> = {};
    for (const p of allPlans) {
      plansMap[p.id] = {
        id: p.id,
        name: p.name,
        papers: p.papers_limit,
        price: p.price_label,
        price_usd: p.price_usd,
        billing_cycle: p.billing_cycle,
        features: Array.isArray(p.features) ? p.features : [],
        description: p.description || "",
      };
    }

    const recent_logs = gradedRows.slice(0, 20).map((r) => {
      const rd =
        r.report_data && typeof r.report_data === "object"
          ? (r.report_data as Record<string, any>)
          : {};
      const pages = Array.isArray(rd.pages) ? rd.pages.length : Number(rd.pages_processed || 1);
      return {
        id: r.id,
        student_name: r.student_name,
        paper_title: r.asg_title || rd.paper_title || "Examination Paper",
        assignment_type: r.asg_type || "pastpaper",
        subject_code: r.asg_subject || rd.paper_code || "",
        pages_processed: pages,
        credits_used: 1,
        status: r.status,
        graded_at: r.created_at.toISOString(),
      };
    });

    return NextResponse.json({
      unit: "papers",
      plan_id: currentPlanObj?.id || activeSub?.plan_id || "free",
      current_plan: currentPlanObj?.name || activeSub?.plan_id || "Starter",
      subscription_status: activeSub?.status || "active",
      period_start: activeSub?.period_start ? activeSub.period_start.toISOString() : null,
      period_end: activeSub?.period_end ? activeSub.period_end.toISOString() : null,
      papers_used: papersUsed,
      papers_remaining: papersRemaining,
      plan_limit: planLimit,
      usage_pct: usagePct,
      by_type,
      alerts,
      recent_logs,
      plans: plansMap,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load usage summary.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
