"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";

interface UsageAlert {
  level: "critical" | "warning" | "ok";
  title: string;
  message: string;
}

interface UsageLogItem {
  id: string;
  student_name: string;
  paper_title: string;
  assignment_type: string;
  subject_code: string;
  pages_processed: number;
  credits_used: number;
  status: string;
  graded_at: string;
}

interface PlanInfo {
  id: string;
  name: string;
  papers: number;
  price: string;
  price_usd: number;
  billing_cycle: string;
  features: string[];
  description: string;
}

interface UsageSummary {
  unit: string;
  plan_id: string;
  current_plan: string;
  subscription_status?: string;
  period_start?: string | null;
  period_end?: string | null;
  papers_used: number;
  papers_remaining: number;
  plan_limit: number;
  usage_pct: number;
  by_type: Record<string, number>;
  alerts: UsageAlert[];
  recent_logs: UsageLogItem[];
  plans: Record<string, PlanInfo>;
}

const TYPE_LABELS: Record<string, string> = {
  pastpaper: "Past Paper",
  classified: "Classified HW",
  exam: "Mock Exam",
  quiz: "Quiz",
};

export default function UsagePage() {
  const { toast } = useToast();
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgradingPlanId, setUpgradingPlanId] = useState<string | null>(null);
  const plansSectionRef = useRef<HTMLDivElement | null>(null);

  const fetchUsage = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/usage/summary", { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Failed to load usage summary");
      setSummary(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach the Python engine for usage stats."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  const handleUpgrade = async (planId: string) => {
    setUpgradingPlanId(planId);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/usage/upgrade", {
        method: "POST",
        headers,
        body: JSON.stringify({ plan_id: planId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Upgrade failed");

      toast.success(
        "Plan Updated",
        `Activated ${data.plan} (+${data.credits_added} papers · ${data.papers_remaining} remaining).`,
        { persist: true, link: "/dashboard/usage" }
      );
      await fetchUsage();
    } catch (err: unknown) {
      toast.error(
        "Upgrade Failed",
        err instanceof Error ? err.message : "Could not upgrade plan."
      );
    } finally {
      setUpgradingPlanId(null);
    }
  };

  const scrollToPlans = () => {
    plansSectionRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const pluralPapers = (n: number) => `${n} paper${n === 1 ? "" : "s"}`;

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Python Engine Metering
            </span>
            {summary && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {summary.current_plan} · {summary.unit}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Usage &amp; Subscription Plans
          </h1>
          <p className="text-sm text-muted mt-1">
            Real-time per-paper AI grading consumption tracked from Neon DB and the Python engine, with quota alerts and instant upgrades.
          </p>
        </div>

        <button
          type="button"
          onClick={scrollToPlans}
          className="h-10 px-5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-md active:scale-95 transition-all cursor-pointer shrink-0 self-start md:self-center"
        >
          View Plans &amp; Upgrade →
        </button>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading engine usage metrics..." />
        </div>
      ) : error || !summary ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error || "Unable to load usage."}</p>
          <button
            type="button"
            onClick={fetchUsage}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Alerts */}
          {summary.alerts.map((alert, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-3xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                alert.level === "critical"
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
                  : alert.level === "warning"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                  : "bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300"
              }`}
            >
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider">{alert.title}</p>
                <p className="text-xs mt-0.5 opacity-90">{alert.message}</p>
              </div>
              {alert.level !== "ok" && (
                <button
                  type="button"
                  onClick={scrollToPlans}
                  className="px-4 py-2 rounded-full bg-secondary text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Upgrade Now
                </button>
              )}
            </div>
          ))}

          {/* Quota Progress & Task Type Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 p-6 rounded-3xl bg-surface border border-border/80 shadow-2xs space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                      Active Subscription: {summary.current_plan}
                    </p>
                    {summary.period_end && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        Renews {summary.period_end}
                      </span>
                    )}
                  </div>
                  <h2 className="text-2xl font-black text-foreground mt-1">
                    {summary.papers_remaining}{" "}
                    <span className="text-sm font-bold text-muted">
                      paper{summary.papers_remaining === 1 ? "" : "s"} remaining
                    </span>
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-extrabold">
                  {summary.usage_pct}% used
                </span>
              </div>

              <div className="h-3.5 w-full rounded-full bg-surface-hover overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, summary.usage_pct)}%` }}
                  transition={{ duration: 0.5 }}
                  className={`h-full rounded-full ${
                    summary.usage_pct >= 85
                      ? "bg-rose-500"
                      : summary.usage_pct >= 60
                      ? "bg-primary"
                      : "bg-secondary"
                  }`}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-muted font-semibold">
                <span>{pluralPapers(summary.papers_used)} graded</span>
                <span>Total Pool: {pluralPapers(summary.plan_limit)}</span>
              </div>
            </div>

            {/* Breakdown by Task Type */}
            <div className="p-6 rounded-3xl bg-surface border border-border/80 shadow-2xs space-y-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                Usage by Task Type
              </p>
              <div className="space-y-2.5">
                {Object.entries(summary.by_type).map(([key, count]) => (
                  <div key={key} className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">{TYPE_LABELS[key] || key}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-hover border border-border font-extrabold text-primary">
                      {pluralPapers(count)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Subscription Plans & Details Grid */}
          <div ref={plansSectionRef} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-foreground">Plans &amp; Paper Packs</h2>
              <p className="text-xs text-muted">
                Choose a monthly plan or add an instant paper top-up. All features and quotas sync with your subscription in Neon DB.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {Object.values(summary.plans).map((plan) => {
                const isCurrent = summary.plan_id === plan.id;
                const isPro = plan.id === "pro";
                const isTopup = plan.billing_cycle === "one_time";
                const isBusy = upgradingPlanId === plan.id;

                return (
                  <div
                    key={plan.id}
                    className={`p-5 rounded-3xl border flex flex-col justify-between gap-5 transition-all ${
                      isPro
                        ? "bg-secondary text-white border-secondary shadow-xl"
                        : isCurrent
                        ? "bg-surface border-primary shadow-md"
                        : "bg-surface border-border/80 shadow-2xs"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                            isPro
                              ? "bg-primary text-white"
                              : isCurrent
                              ? "bg-primary/15 text-primary"
                              : "bg-surface-hover text-muted"
                          }`}
                        >
                          {isCurrent
                            ? "Current Plan"
                            : isPro
                            ? "Best Value"
                            : isTopup
                            ? "Add-On"
                            : "Trial"}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isPro ? "text-white/70" : "text-muted"
                          }`}
                        >
                          {isTopup ? `+${plan.papers} papers` : `${plan.papers.toLocaleString()} papers`}
                        </span>
                      </div>

                      <div>
                        <h3
                          className={`text-base font-extrabold ${
                            isPro ? "text-white" : "text-foreground"
                          }`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`text-2xl font-black mt-1 ${
                            isPro ? "text-primary" : "text-foreground"
                          }`}
                        >
                          {plan.price}
                        </p>
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            isPro ? "text-white/75" : "text-muted"
                          }`}
                        >
                          {plan.description}
                        </p>
                      </div>

                      {Array.isArray(plan.features) && plan.features.length > 0 && (
                        <ul className="space-y-1.5 pt-2 border-t border-current/10">
                          {plan.features.map((feat, i) => (
                            <li
                              key={i}
                              className={`text-xs flex items-start gap-2 ${
                                isPro ? "text-white/90" : "text-foreground/90"
                              }`}
                            >
                              <svg
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  isPro ? "text-primary" : "text-emerald-600"
                                }`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2.4}
                                  d="M5 13l4 4L19 7"
                                />
                              </svg>
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {plan.id === "starter" ? (
                      <div
                        className={`w-full py-2.5 rounded-full text-center text-xs font-bold border ${
                          isCurrent
                            ? "border-primary/40 text-primary bg-primary/5"
                            : "border-border text-muted"
                        }`}
                      >
                        {isCurrent ? "Active Free Trial" : "Included Free Tier"}
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!!upgradingPlanId || (isCurrent && !isTopup)}
                        onClick={() => handleUpgrade(plan.id)}
                        className={`w-full py-2.5 rounded-full text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                          isCurrent && !isTopup
                            ? "bg-emerald-600 text-white opacity-90 cursor-default"
                            : isPro
                            ? "bg-primary hover:bg-primary/90 text-white shadow-md"
                            : "bg-secondary hover:bg-[#1a1020] text-white shadow-xs"
                        }`}
                      >
                        {isBusy ? (
                          <CatLoader inline size="sm" text="Applying..." />
                        ) : isCurrent && !isTopup ? (
                          <span>Active Plan</span>
                        ) : isTopup ? (
                          <span>Add +{plan.papers} Papers ({plan.price})</span>
                        ) : (
                          <span>Switch to {plan.name} →</span>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detailed Per-Paper Usage Log */}
          <div className="bg-surface rounded-3xl border border-border/80 overflow-hidden shadow-2xs">
            <div className="p-5 border-b border-border/70 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-foreground">Recent Paper Usage Log</h2>
                <p className="text-xs text-muted">Each AI-graded paper consumes 1 credit</p>
              </div>
              <span className="text-xs font-bold text-muted">{summary.recent_logs.length} recent entries</span>
            </div>

            {summary.recent_logs.length === 0 ? (
              <div className="py-14 text-center text-xs text-muted">
                No papers graded yet. Usage entries will appear here automatically after grading.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border/80 bg-surface-hover/50 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                      <th className="py-3 px-5">Student</th>
                      <th className="py-3 px-4">Paper / Assignment</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Pages</th>
                      <th className="py-3 px-4">Graded At</th>
                      <th className="py-3 px-5 text-right">Usage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {summary.recent_logs.map((log) => (
                      <tr key={log.id} className="hover:bg-surface-hover/30 transition-colors">
                        <td className="py-3 px-5 font-extrabold text-foreground">{log.student_name}</td>
                        <td className="py-3 px-4 font-semibold text-foreground">{log.paper_title}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                            {TYPE_LABELS[log.assignment_type] || log.assignment_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted">{log.pages_processed} pg</td>
                        <td className="py-3 px-4 text-muted">{log.graded_at}</td>
                        <td className="py-3 px-5 text-right font-extrabold text-primary">
                          -{log.credits_used} paper
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
