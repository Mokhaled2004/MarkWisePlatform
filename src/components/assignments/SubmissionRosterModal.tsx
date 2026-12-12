"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";

export interface SubmissionItem {
  id: string;
  student_name: string;
  candidate_number?: string | null;
  file_path?: string | null;
  submission_status: string;
  total_marks_awarded: number;
  total_marks_available: number;
  percentage: string;
  grade: string;
  is_late: boolean;
  created_at: string;
}

interface SubmissionRosterModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignmentCode: string | null;
  assignmentTitle: string;
}

export function SubmissionRosterModal({
  isOpen,
  onClose,
  assignmentCode,
  assignmentTitle,
}: SubmissionRosterModalProps) {
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ontime" | "late">("all");

  useEffect(() => {
    if (!isOpen || !assignmentCode) return;

    let isMounted = true;
    async function loadSubmissions() {
      if (!assignmentCode) return;
      try {
        setIsLoading(true);
        setError(null);
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        let res = await fetch(`/api/assignments/submissions?code=${encodeURIComponent(assignmentCode)}`, { headers });
        if (!res.ok && res.status === 404) {
          res = await fetch(`/api/assignments/${encodeURIComponent(assignmentCode)}/submissions`, { headers });
        }
        const data = await res.json().catch(() => null);

        if (!res.ok) {
          throw new Error(data?.error || data?.detail || `Failed with status ${res.status}`);
        }

        if (isMounted) {
          setSubmissions(data?.submissions || []);
        }
      } catch (err: unknown) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Error fetching submissions");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadSubmissions();
    return () => {
      isMounted = false;
    };
  }, [isOpen, assignmentCode]);

  const onTimeCount = submissions.filter((s) => !s.is_late).length;
  const lateCount = submissions.filter((s) => s.is_late).length;

  const filtered = submissions.filter((s) => {
    const matchesSearch =
      s.student_name.toLowerCase().includes(search.toLowerCase()) ||
      (s.candidate_number && s.candidate_number.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "ontime"
        ? !s.is_late
        : s.is_late;

    return matchesSearch && matchesStatus;
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-secondary/40 backdrop-blur-xs"
            onClick={onClose}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: "spring", duration: 0.35, bounce: 0.1 }}
            className="relative w-full max-w-2xl bg-surface rounded-4xl border border-border shadow-2xl p-6 sm:p-7 z-10 max-h-[88vh] flex flex-col"
          >
            {/* Close Button */}
            <button
              onClick={onClose}
              className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Header */}
            <div className="mb-4 pr-10">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-wider">
                  Submission Roster
                </span>
                <span className="font-mono text-xs font-bold text-muted bg-surface-hover px-2 py-0.5 rounded-md border border-border">
                  {assignmentCode}
                </span>
              </div>
              <h2 className="text-xl font-extrabold text-foreground tracking-tight line-clamp-1">
                {assignmentTitle}
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Review submitted homework papers and track student submission statuses.
              </p>
            </div>

            {/* Toolbar: Search & Segmented Filter Pills */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 pt-1">
              {/* Search Bar */}
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder="Filter student name or candidate ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary focus:ring-1 focus:ring-secondary/15 outline-hidden"
                />
              </div>

              {/* AI Batch Grade UI Button */}
              <button
                type="button"
                onClick={() => alert("AI Batch Grading pipeline will automatically process these papers and populate your Grading Queue!")}
                className="px-4 py-2 rounded-2xl bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-all active:scale-95"
              >
                <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span>Batch Grade All with AI</span>
              </button>
            </div>

            {/* Filter Pills: All / On Time / Late */}
            <div className="flex items-center gap-1.5 mb-3 pb-2 border-b border-border/60">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === "all"
                    ? "bg-secondary text-white shadow-2xs"
                    : "bg-surface-hover text-muted hover:text-foreground"
                }`}
              >
                All ({submissions.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("ontime")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === "ontime"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                }`}
              >
                On Time ({onTimeCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("late")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === "late"
                    ? "bg-amber-600 text-white shadow-2xs"
                    : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                }`}
              >
                Late ({lateCount})
              </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto pr-1 space-y-2.5 min-h-[220px]">
              {isLoading ? (
                <div className="py-14 flex flex-col items-center justify-center">
                  <CatLoader size="md" text="Loading submissions..." />
                </div>
              ) : error ? (
                <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium text-center">
                  {error}
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-12 text-center text-muted">
                  <div className="w-12 h-12 rounded-2xl bg-surface-hover flex items-center justify-center mx-auto mb-2 text-muted">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <p className="text-xs font-bold text-foreground">No submissions found</p>
                  <p className="text-[11px] text-muted mt-0.5">
                    {search || statusFilter !== "all"
                      ? "No students match your active filters."
                      : "No student has submitted work for this assignment yet."}
                  </p>
                </div>
              ) : (
                filtered.map((sub) => {
                  const fileName = sub.file_path ? sub.file_path.split("/").pop() : "Homework_File.pdf";
                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded-2xl bg-surface-hover border border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-secondary/30 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-secondary text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                          {sub.student_name.slice(0, 2).toUpperCase()}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-foreground truncate max-w-[160px] sm:max-w-[220px]">
                              {sub.student_name}
                            </span>
                            {sub.candidate_number && (
                              <span className="text-[10px] font-mono font-bold text-muted bg-surface px-1.5 py-0.5 rounded border border-border">
                                #{sub.candidate_number}
                              </span>
                            )}
                            <span
                              className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                                sub.is_late
                                  ? "bg-amber-500/15 text-amber-600"
                                  : "bg-emerald-500/15 text-emerald-600"
                              }`}
                            >
                              {sub.is_late ? "Late" : "On Time"}
                            </span>
                          </div>

                          {/* Replaced Page Emoji with Clean SVG Document Icon */}
                          <div className="flex items-center gap-1.5 text-[11px] text-muted truncate max-w-[220px] sm:max-w-[280px] mt-0.5">
                            <svg className="w-3.5 h-3.5 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            <span className="truncate">{fileName}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Timestamp + Status */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-border/60">
                        <div className="text-right">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
                            {sub.submission_status === "PENDING_GRADING" ? "Pending AI Grading" : sub.submission_status}
                          </span>
                          <p className="text-[10px] text-muted mt-0.5">
                            {new Date(sub.created_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>

                        <span className="w-8 h-8 rounded-xl bg-surface border border-border flex items-center justify-center text-muted text-xs font-bold" title="Recorded">
                          ✓
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Summary */}
            <div className="mt-4 pt-3 border-t border-border/80 flex items-center justify-between text-xs text-muted">
              <span>Showing: <strong className="text-foreground">{filtered.length} of {submissions.length}</strong></span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-full bg-background hover:bg-surface-hover border border-border text-xs font-bold text-foreground cursor-pointer transition-all"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
