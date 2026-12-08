"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";

interface SubmissionRow {
  id: string;
  student_name?: string | null;
  student_avatar_url?: string | null;
  candidate_number?: string | null;
  assignment_title?: string | null;
  assignment_type?: string | null;
  total_marks_awarded?: number | null;
  total_marks_available?: number | null;
  percentage?: string | number | null;
  grade?: string | null;
  submission_status?: string | null;
  created_at?: string | null;
}

type StatusTab = "ALL" | "PENDING" | "GRADED";

function formatTypeLabel(type?: string | null): string {
  const t = (type || "").toLowerCase();
  if (t === "exam") return "Mock Exam";
  if (t === "quiz") return "Quiz";
  if (t === "pastpaper") return "Past Paper";
  if (t === "classified" || t === "classified_pastpaper") return "Classified";
  return "Assessment";
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 60) return `${Math.max(1, diffMins)}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getStatusBadge(status?: string | null) {
  const s = (status || "").toUpperCase();
  if (s === "PENDING_GRADING") {
    return {
      label: "Pending",
      className: "bg-primary-light text-primary-hover border-primary/25",
      dotClass: "bg-primary animate-pulse",
    };
  }
  if (s === "REVIEWED") {
    return {
      label: "Reviewed",
      className: "bg-secondary-light text-secondary border-secondary/20",
      dotClass: "bg-secondary",
    };
  }
  return {
    label: "AI Graded",
    className: "bg-[#ecfdf5] text-success border-[#a7f3d0]",
    dotClass: "bg-success",
  };
}

export function RecentSubmissionsCard() {
  const { isTeacher, role, user } = useAuth();
  const { activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [rows, setRows] = useState<SubmissionRow[]>([]);
  const [tab, setTab] = useState<StatusTab>("ALL");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchSubmissions = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const endpoint = isStudent
        ? `/api/reports?${params.toString()}`
        : `/api/grading/queue?${params.toString()}`;

      const res = await fetch(endpoint, { headers });
      if (res.ok) {
        const data = await res.json();
        const list = isStudent
          ? Array.isArray(data.reports)
            ? data.reports
            : []
          : Array.isArray(data.queue)
          ? data.queue
          : Array.isArray(data.submissions)
          ? data.submissions
          : [];
        setRows(list);
      }
    } catch {
      // keep previous state on transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId, isStudent]);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (isStudent || tab === "ALL") return true;
      const s = (r.submission_status || "").toUpperCase();
      if (tab === "PENDING") return s === "PENDING_GRADING";
      return s !== "PENDING_GRADING";
    });
  }, [rows, tab, isStudent]);

  const visibleRows = filteredRows.slice(0, 6);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: 0.05 }}
      className="h-[400px] max-h-[400px] rounded-3xl bg-surface border border-border p-5 sm:p-6 shadow-xs flex flex-col justify-between overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-border/70 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-background border border-border flex items-center justify-center text-secondary shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-foreground tracking-tight">
              {isStudent ? "My Recent Submissions" : "Recent Submissions"}
            </h2>
            <p className="text-[11px] text-muted">
              {isStudent
                ? "Latest evaluated papers & grades"
                : "Latest student uploads and AI grading activity"}
            </p>
          </div>
        </div>

        {!isStudent && (
          <div className="inline-flex items-center p-1 rounded-full bg-background border border-border self-start sm:self-auto">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "PENDING", label: "Pending" },
                { id: "GRADED", label: "Graded" },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                    active
                      ? "bg-secondary text-white shadow-2xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Rows (scrollable within locked height, hidden scrollbar) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar py-1.5">
        {isLoading ? (
          <div className="space-y-2.5 pt-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 rounded-2xl bg-muted-light/60 animate-pulse" />
            ))}
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-10 h-10 rounded-2xl bg-background border border-border flex items-center justify-center text-muted mb-2">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <p className="text-xs font-bold text-foreground">No submissions found</p>
            <p className="text-[11px] text-muted mt-0.5 max-w-xs">
              {tab === "PENDING"
                ? "There are no ungraded papers waiting in the queue."
                : "Student uploads will appear here as soon as they submit."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {visibleRows.map((row) => {
              const name = (row.student_name || "Student").trim();
              const initial = name.charAt(0).toUpperCase() || "S";
              const status = getStatusBadge(row.submission_status);
              const isPending = (row.submission_status || "").toUpperCase() === "PENDING_GRADING";
              const pct =
                row.percentage !== null && row.percentage !== undefined
                  ? `${parseFloat(String(row.percentage).replace("%", ""))}%`
                  : null;
              const marks =
                typeof row.total_marks_awarded === "number" &&
                typeof row.total_marks_available === "number" &&
                row.total_marks_available > 0
                  ? `${row.total_marks_awarded}/${row.total_marks_available}`
                  : null;

              const targetHref = isPending ? "/dashboard/grading" : "/dashboard/reports";

              return (
                <Link
                  key={row.id}
                  href={targetHref}
                  className="group flex items-center justify-between gap-3 py-3 px-2 rounded-2xl hover:bg-background transition-colors"
                >
                  {/* Student + Task */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {(() => {
                      const avatarUrl = row.student_avatar_url || (isStudent ? user?.avatar_url : null);
                      if (avatarUrl) {
                        return (
                          <div className="w-9 h-9 rounded-full bg-muted-light border border-secondary/15 overflow-hidden shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={avatarUrl} alt={name} className="w-full h-full object-cover" />
                          </div>
                        );
                      }
                      return (
                        <div className="w-9 h-9 rounded-full bg-secondary-light border border-secondary/15 text-secondary font-extrabold text-xs flex items-center justify-center shrink-0">
                          {initial}
                        </div>
                      );
                    })()}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-foreground truncate group-hover:text-primary transition-colors">
                          {name}
                        </span>
                        {row.candidate_number && (
                          <span className="text-[10px] font-mono text-muted shrink-0">
                            #{row.candidate_number}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] text-muted truncate">
                          {row.assignment_title || "Assessment"}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-muted-light text-muted shrink-0">
                          {formatTypeLabel(row.assignment_type)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Score + Status + Date */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right hidden sm:block">
                      {isPending ? (
                        <span className="text-[11px] font-semibold text-muted">Awaiting AI</span>
                      ) : (
                        <div className="text-xs font-extrabold text-foreground tabular-nums">
                          {pct || "—"}
                          {marks && (
                            <span className="text-[10px] font-normal text-muted ml-1">
                              ({marks})
                            </span>
                          )}
                        </div>
                      )}
                      <span className="text-[10px] text-muted block">
                        {formatDateShort(row.created_at)}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${status.className}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass}`} />
                      {status.label}
                    </span>

                    <span className="text-xs font-bold text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all">
                      &rarr;
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer with View All at bottom */}
      <div className="flex items-center justify-between pt-3 border-t border-border/60 text-[11px] font-semibold shrink-0">
        <span className="text-muted">
          {isLoading
            ? "Loading..."
            : `Showing ${visibleRows.length} of ${filteredRows.length} submissions`}
        </span>
        <Link
          href={isStudent ? "/dashboard/reports" : "/dashboard/grading"}
          className="text-primary font-bold hover:underline inline-flex items-center gap-1 shrink-0"
        >
          View All &rarr;
        </Link>
      </div>
    </motion.div>
  );
}
