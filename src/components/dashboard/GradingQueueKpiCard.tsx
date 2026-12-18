"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";

function StackedPapersIllustration({ hasPending }: { hasPending: boolean }) {
  return (
    <div className="pointer-events-none select-none absolute -right-1 -bottom-2 z-20 w-24 h-24">
      <svg
        viewBox="0 0 110 110"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-sm transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105"
      >
        {/* Back sheet (rotated left) */}
        <g className="origin-[65px_75px] transition-transform duration-300 group-hover:-rotate-6">
          <rect
            x="24"
            y="24"
            width="58"
            height="72"
            rx="10"
            transform="rotate(-10 24 24)"
            fill="#f2ede4"
            stroke="#ebe3d7"
            strokeWidth="2"
          />
        </g>

        {/* Middle sheet (rotated right) */}
        <g className="origin-[65px_75px] transition-transform duration-300 group-hover:rotate-3">
          <rect
            x="32"
            y="20"
            width="58"
            height="72"
            rx="10"
            transform="rotate(5 32 20)"
            fill="#faf8f4"
            stroke="#ebe3d7"
            strokeWidth="2"
          />
        </g>

        {/* Front sheet */}
        <rect
          x="26"
          y="22"
          width="60"
          height="74"
          rx="11"
          fill="#ffffff"
          stroke="#ebe3d7"
          strokeWidth="2"
        />

        {/* Subtle ruled exam lines */}
        <line x1="37" y1="40" x2="74" y2="40" stroke="#ebe3d7" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="37" y1="50" x2="68" y2="50" stroke="#ebe3d7" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="37" y1="60" x2="72" y2="60" stroke="#ebe3d7" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="37" y1="70" x2="58" y2="70" stroke="#ebe3d7" strokeWidth="2.5" strokeLinecap="round" />

        {/* Amber / Emerald status badge */}
        <circle
          cx="76"
          cy="28"
          r="12"
          fill={hasPending ? "#ff8c12" : "#10b981"}
          stroke="#ffffff"
          strokeWidth="2.5"
        />
        {hasPending ? (
          <path
            d="M72 28.5L74.8 31.3L80.5 25.5"
            stroke="#ffffff"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M72 28.5L74.8 31.3L80.5 25.5"
            stroke="#ffffff"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}

export function GradingQueueKpiCard() {
  const { isTeacher, role } = useAuth();
  const { activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [count, setCount] = useState<number>(0);
  const [reviewCount, setReviewCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchKpi = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      if (isStudent) {
        const res = await fetch(`/api/reports?${params.toString()}`, { headers });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data.reports) ? data.reports : [];
          setCount(list.length);
        }
      } else {
        const res = await fetch(`/api/sidebar/counts?${params.toString()}`, { headers });
        if (res.ok) {
          const data = await res.json();
          setCount(data.counts?.["grading-queue"] ?? 0);
          setReviewCount(data.counts?.reports ?? 0);
        }
      }
    } catch {
      // keep previous value on transient network error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId, isStudent]);

  useEffect(() => {
    fetchKpi();
  }, [fetchKpi]);

  const totalActionable = count + reviewCount;
  const gradedShare =
    totalActionable > 0 ? Math.round((reviewCount / totalActionable) * 100) : 100;

  if (isStudent) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.2 }}
        className="h-full"
      >
        <Link
          href="/dashboard/reports"
          className="group relative flex flex-col justify-between h-full min-h-[156px] rounded-3xl bg-surface border border-border p-5 shadow-xs hover:border-primary/50 hover:shadow-md hover:shadow-primary/5 transition-all"
        >
          <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
            <div className="absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-primary/10 blur-xl group-hover:bg-primary/20 transition-colors" />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-2xl bg-primary-light border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                  Graded Exams
                </span>
                <span className="text-[10px] text-muted/80">Examiner Reports</span>
              </div>
            </div>

            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-primary-light text-primary border border-primary/20">
              {isLoading ? "Syncing" : "Live"}
            </span>
          </div>

          <div className="relative z-10 pr-24 my-2.5">
            <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
              {isLoading ? "—" : count}
              <span className="text-sm font-bold text-muted ml-1.5">
                {count === 1 ? "Paper" : "Papers"}
              </span>
            </div>
          </div>

          <div className="relative z-10 pr-24 flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] font-semibold">
            <span className="text-muted truncate">
              {isLoading ? "Loading..." : count > 0 ? "Feedback ready" : "No papers yet"}
            </span>
            <span className="text-primary font-bold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform shrink-0">
              Open &rarr;
            </span>
          </div>

          <StackedPapersIllustration hasPending={count > 0} />
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2 }}
      className="h-full"
    >
      <Link
        href="/dashboard/grading"
        className="group relative flex flex-col justify-between h-full min-h-[156px] rounded-3xl bg-surface border border-border p-5 shadow-xs hover:border-primary/50 hover:shadow-md hover:shadow-primary/5 transition-all"
      >
        {/* Clipped ambient glow layer */}
        <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
          <div
            className={`absolute -right-4 -bottom-4 w-28 h-28 rounded-full blur-xl transition-colors ${
              count > 0
                ? "bg-primary/15 group-hover:bg-primary/25"
                : "bg-success/10 group-hover:bg-success/20"
            }`}
          />
        </div>

        {/* Header */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-2xl border flex items-center justify-center shrink-0 transition-colors ${
                count > 0
                  ? "bg-primary-light border-primary/25 text-primary"
                  : "bg-[#ecfdf5] border-[#a7f3d0] text-success"
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                />
              </svg>
            </div>
            <div>
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                Grading Queue
              </span>
              <span className="text-[10px] text-muted/80">
                {reviewCount > 0 ? `${reviewCount} awaiting review` : "AI Marker Pipeline"}
              </span>
            </div>
          </div>

          {isLoading ? (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-muted-light text-muted">
              Syncing
            </span>
          ) : count > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-primary text-white shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              {count} Pending
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#ecfdf5] text-success border border-[#a7f3d0]">
              <span className="w-1.5 h-1.5 rounded-full bg-success" />
              All Clear
            </span>
          )}
        </div>

        {/* Middle: Big Metric + Progress Bar */}
        <div className="relative z-10 pr-24 my-2.5 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
              {isLoading ? "—" : count}
              <span className="text-sm font-bold text-muted ml-1.5">
                {count === 1 ? "Paper" : "Papers"}
              </span>
            </div>
            {!isLoading && (
              <span
                className={`text-[11px] font-bold shrink-0 ${
                  count > 0 ? "text-primary" : "text-success"
                }`}
              >
                {count > 0
                  ? `${reviewCount} of ${totalActionable} graded`
                  : "Nothing to grade"}
              </span>
            )}
          </div>

          <div className="h-1.5 w-full rounded-full bg-muted-light overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                count > 0 ? "bg-primary" : "bg-success"
              }`}
              style={{
                width: isLoading
                  ? "30%"
                  : count > 0
                  ? `${Math.max(12, gradedShare)}%`
                  : "100%",
              }}
            />
          </div>
        </div>

        {/* Footer CTA */}
        <div className="relative z-10 pr-24 flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] font-semibold">
          <span className="text-muted truncate">
            {isLoading
              ? "Checking..."
              : count > 0
              ? "Ready to grade"
              : reviewCount > 0
              ? `${reviewCount} in Reports`
              : "All caught up"}
          </span>
          <span className="text-primary font-bold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform shrink-0">
            Open &rarr;
          </span>
        </div>

        <StackedPapersIllustration hasPending={count > 0} />
      </Link>
    </motion.div>
  );
}
