"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";

function TrendBarsIllustration({ hasData }: { hasData: boolean }) {
  return (
    <div className="pointer-events-none select-none absolute -right-1 -bottom-2 z-20 w-24 h-24">
      <svg
        viewBox="0 0 110 110"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-sm transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105"
      >
        {/* Card backdrop */}
        <rect
          x="22"
          y="24"
          width="68"
          height="70"
          rx="12"
          fill="#ffffff"
          stroke="#ebe3d7"
          strokeWidth="2"
        />

        {/* Rising bars */}
        <rect x="34" y="66" width="9" height="18" rx="4" fill="#f2ede4" />
        <rect x="47" y="56" width="9" height="28" rx="4" fill="#26192e" fillOpacity="0.22" />
        <rect x="60" y="48" width="9" height="36" rx="4" fill="#26192e" />
        <rect
          x="73"
          y="38"
          width="9"
          height="46"
          rx="4"
          fill={hasData ? "#10b981" : "#ff8c12"}
        />

        {/* Trend sparkline */}
        <path
          d="M36 56L50 47L63 39L78 30"
          stroke="#ff8c12"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="78" cy="30" r="4" fill="#ff8c12" stroke="#ffffff" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

interface ReportRow {
  percentage?: string | number | null;
  total_marks_awarded?: number | null;
  total_marks_available?: number | null;
}

function getPredictedGrade(avg: number | null): string {
  if (avg === null) return "—";
  if (avg >= 80) return "A*";
  if (avg >= 70) return "A";
  if (avg >= 60) return "B";
  if (avg >= 50) return "C";
  if (avg >= 40) return "D";
  return "E";
}

export function ClassAverageKpiCard() {
  const { isTeacher, role } = useAuth();
  const { activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [avgPct, setAvgPct] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchAverage = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/reports?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const reports: ReportRow[] = Array.isArray(data.reports) ? data.reports : [];
        setReportCount(reports.length);

        const scores = reports
          .map((r) => {
            if (r.percentage !== null && r.percentage !== undefined) {
              const num = parseFloat(String(r.percentage).replace("%", ""));
              if (!Number.isNaN(num)) return num;
            }
            if (
              typeof r.total_marks_awarded === "number" &&
              typeof r.total_marks_available === "number" &&
              r.total_marks_available > 0
            ) {
              return (r.total_marks_awarded / r.total_marks_available) * 100;
            }
            return null;
          })
          .filter((v): v is number => v !== null);

        if (scores.length > 0) {
          const sum = scores.reduce((a, b) => a + b, 0);
          setAvgPct(Math.round((sum / scores.length) * 10) / 10);
        } else {
          setAvgPct(null);
        }
      }
    } catch {
      // keep previous value
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchAverage();
  }, [fetchAverage]);

  const grade = getPredictedGrade(avgPct);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, delay: 0.1 }}
      className="h-full"
    >
      <Link
        href="/dashboard/reports"
        className="group relative flex flex-col justify-between h-full min-h-[156px] rounded-3xl bg-surface border border-border p-5 shadow-xs hover:border-success/50 hover:shadow-md hover:shadow-success/5 transition-all"
      >
        {/* Clipped ambient glow */}
        <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
          <div className="absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-success/10 blur-xl group-hover:bg-success/20 transition-colors" />
        </div>

        {/* Header */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-2xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-success shrink-0">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                />
              </svg>
            </div>
            <div>
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                {isStudent ? "Average Score" : "Class Average"}
              </span>
              <span className="text-[10px] text-muted/80">
                {reportCount > 0
                  ? `${reportCount} graded ${reportCount === 1 ? "paper" : "papers"}`
                  : "From AI corrections"}
              </span>
            </div>
          </div>

          {isLoading ? (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-muted-light text-muted">
              Syncing
            </span>
          ) : avgPct !== null ? (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#ecfdf5] text-success border border-[#a7f3d0] shrink-0">
              Grade {grade}
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-muted-light text-muted shrink-0">
              No Data
            </span>
          )}
        </div>

        {/* Middle: Big Metric + Score Progress Bar */}
        <div className="relative z-10 pr-24 my-2.5 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
              {isLoading ? "—" : avgPct !== null ? `${avgPct}%` : "—"}
            </div>
            {!isLoading && avgPct !== null && (
              <span className="text-[11px] font-mono font-bold text-success shrink-0">
                Est. {grade}
              </span>
            )}
          </div>

          <div className="h-1.5 w-full rounded-full bg-muted-light overflow-hidden">
            <div
              className="h-full rounded-full bg-success transition-all duration-500"
              style={{
                width: isLoading ? "30%" : avgPct !== null ? `${Math.max(8, avgPct)}%` : "8%",
              }}
            />
          </div>
        </div>

        {/* Footer CTA */}
        <div className="relative z-10 pr-24 flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] font-semibold">
          <span className="text-muted truncate">
            {isLoading
              ? "Calculating..."
              : avgPct !== null
              ? "Verified mark parity"
              : "Awaiting results"}
          </span>
          <span className="text-success font-bold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform shrink-0">
            Reports &rarr;
          </span>
        </div>

        <TrendBarsIllustration hasData={avgPct !== null} />
      </Link>
    </motion.div>
  );
}
