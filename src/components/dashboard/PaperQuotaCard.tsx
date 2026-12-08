"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";

interface UsageSummaryData {
  current_plan: string;
  papers_used: number;
  papers_remaining: number;
  plan_limit: number;
  usage_pct: number;
}

export function PaperQuotaCard() {
  const { user, isTeacher, role } = useAuth();
  const isStudent = !isTeacher && role === "student";

  const [usage, setUsage] = useState<UsageSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(!isStudent);

  const fetchUsage = useCallback(async () => {
    if (isStudent) return;
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/usage/summary", { headers });
      if (res.ok) {
        const data = await res.json();
        setUsage(data);
      }
    } catch {
      // keep fallback state if Python engine is offline
    } finally {
      setIsLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  if (isStudent) {
    const credits = user?.credits ?? 250;
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.12 }}
        className="flex-1 min-h-[160px] rounded-3xl bg-surface border border-border p-5 shadow-xs flex flex-col justify-between"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-foreground uppercase tracking-wider">
            My Credits
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-primary-light text-primary border border-primary/20">
            Active
          </span>
        </div>

        <div className="my-2">
          <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
            {credits}
            <span className="text-xs font-bold text-muted ml-1.5">credits left</span>
          </div>
          <p className="text-[11px] text-muted mt-1.5">
            Available for AI practice &amp; exam evaluations.
          </p>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-border/60 text-[11px] font-semibold">
          <span className="text-muted">Monthly allowance</span>
          <Link href="/dashboard/usage" className="text-primary font-bold hover:underline">
            Details &rarr;
          </Link>
        </div>
      </motion.div>
    );
  }

  const used = usage?.papers_used ?? 0;
  const limit = usage?.plan_limit ?? 0;
  const remaining = usage?.papers_remaining ?? 0;
  const pct = usage?.usage_pct ?? (limit > 0 ? Math.round((used / limit) * 100) : 0);
  const isNearLimit = pct >= 80;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: 0.12 }}
      className="flex-1 min-h-[160px] rounded-3xl bg-surface border border-border p-5 shadow-xs flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-extrabold text-foreground uppercase tracking-wider block truncate">
            Paper Quota
          </span>
          <span className="text-[10px] text-muted block truncate">
            Monthly AI grading allowance
          </span>
        </div>

        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-secondary text-white shrink-0">
          {isLoading ? "Syncing" : usage?.current_plan || "Starter"}
        </span>
      </div>

      {/* Quota Metric + Progress */}
      <div className="space-y-2 my-2">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
            {isLoading ? "—" : usage ? used : "—"}
            {usage && (
              <span className="text-xs font-bold text-muted ml-1.5">
                / {limit} papers
              </span>
            )}
          </div>
          {usage && (
            <span
              className={`text-[11px] font-mono font-bold ${
                isNearLimit ? "text-primary" : "text-success"
              }`}
            >
              {remaining} left
            </span>
          )}
        </div>

        <div className="h-2 w-full rounded-full bg-muted-light overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isNearLimit ? "bg-primary" : "bg-secondary"
            }`}
            style={{
              width: isLoading ? "25%" : usage ? `${Math.min(100, Math.max(6, pct))}%` : "6%",
            }}
          />
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-2.5 border-t border-border/60 text-[11px] font-semibold">
        <span className="text-muted truncate">
          {usage ? `${pct}% of monthly quota used` : "Engine usage metering"}
        </span>
        <Link
          href="/dashboard/usage"
          className="text-primary font-bold hover:underline shrink-0"
        >
          Manage Plan &rarr;
        </Link>
      </div>
    </motion.div>
  );
}
