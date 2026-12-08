"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";
import { useToast } from "@/lib/context/NotificationContext";

interface ReportReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
  submissionId?: string | null;
  studentName: string;
  candidateNumber?: string | null;
  assignmentTitle?: string;
  totalAwarded: number;
  totalAvailable: number;
  percentage: string;
  grade: string;
  teacherScoreOverride?: number | null;
  teacherFeedback?: string | null;
  reportData: Record<string, any> | null;
}

export function ReportReviewModal({
  isOpen,
  onClose,
  onSaved,
  submissionId,
  studentName,
  candidateNumber,
  assignmentTitle,
  totalAwarded,
  totalAvailable,
  percentage,
  grade,
  teacherScoreOverride,
  teacherFeedback,
  reportData,
}: ReportReviewModalProps) {
  const { toast } = useToast();
  const [overrideScore, setOverrideScore] = useState<string>("");
  const [feedback, setFeedback] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setOverrideScore(
      teacherScoreOverride !== null && teacherScoreOverride !== undefined
        ? String(teacherScoreOverride)
        : String(totalAwarded)
    );
    setFeedback(teacherFeedback || "");
  }, [teacherScoreOverride, teacherFeedback, totalAwarded, isOpen]);

  const handleSaveReview = async () => {
    if (!submissionId) {
      onClose();
      return;
    }
    setIsSaving(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/reports`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          id: submissionId,
          teacher_score_override: overrideScore !== "" ? Number(overrideScore) : null,
          teacher_feedback: feedback,
          submission_status: "REVIEWED",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save review");
      }
      toast.success("Review Saved", `${studentName}'s paper marked as Reviewed.`);
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      toast.error("Save Failed", err instanceof Error ? err.message : "Could not save review.");
    } finally {
      setIsSaving(false);
    }
  };

  const isAutoMode = reportData?.grading_mode === "auto" || (Array.isArray(reportData?.questions) && reportData.questions[0]?.paper_info !== undefined);
  const questions: any[] = Array.isArray(reportData?.questions) ? reportData.questions : [];
  const strengths: string[] = Array.isArray(reportData?.strengths_summary) ? reportData.strengths_summary : [];
  const improvements: string[] = Array.isArray(reportData?.improvement_summary) ? reportData.improvement_summary : [];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", duration: 0.32, bounce: 0.1 }}
            className="relative w-full max-w-3xl bg-surface rounded-4xl border border-border/80 shadow-2xl p-6 sm:p-7 z-10 max-h-[90vh] overflow-y-auto no-scrollbar space-y-6"
          >
            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Header Summary */}
            <div className="pr-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-wider">
                    {isAutoMode ? "Auto-Matched & Graded" : "Past Paper Diagnostic"}
                  </span>
                  {assignmentTitle && (
                    <span className="px-3 py-1 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                      {assignmentTitle}
                    </span>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                  {studentName}
                  {candidateNumber && (
                    <span className="ml-2 text-xs font-mono text-muted font-semibold">
                      #{candidateNumber}
                    </span>
                  )}
                </h2>
              </div>

              {submissionId && (
                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center flex-wrap">
                  <a
                    href={`/api/corrections/reports/${encodeURIComponent(submissionId)}/parent-pdf`}
                    download
                    className="px-3.5 py-2 rounded-full bg-primary hover:bg-primary/90 text-white text-xs font-extrabold shadow-xs transition-all inline-flex items-center gap-1.5"
                    title="Simple 1-page Parent Summary PDF"
                  >
                    <span>Parent PDF</span>
                  </a>
                  <a
                    href={`/api/corrections/reports/${encodeURIComponent(submissionId)}/pdf`}
                    download
                    className="px-3.5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5"
                  >
                    <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Full PDF</span>
                  </a>
                </div>
              )}
            </div>

            {/* Score Banner */}
            <div className="grid grid-cols-3 gap-3 p-4 rounded-3xl bg-secondary text-white shadow-md">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Marks</p>
                <p className="text-xl sm:text-2xl font-black mt-0.5">
                  {totalAwarded} <span className="text-sm font-semibold text-white/60">/ {totalAvailable}</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Percentage</p>
                <p className="text-xl sm:text-2xl font-black text-primary mt-0.5">{percentage}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Grade</p>
                <p className="text-xl sm:text-2xl font-black mt-0.5">{grade}</p>
              </div>
            </div>

            {/* Strengths & Improvements (if available) */}
            {(strengths.length > 0 || improvements.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {strengths.length > 0 && (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1.5">
                      Strengths
                    </p>
                    <ul className="space-y-1 text-xs text-foreground/90 list-disc pl-4">
                      {strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {improvements.length > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1.5">
                      Areas to Improve
                    </p>
                    <ul className="space-y-1 text-xs text-foreground/90 list-disc pl-4">
                      {improvements.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Question Breakdown */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                Question Breakdown ({questions.length})
              </h3>

              {questions.length === 0 ? (
                <div className="p-5 rounded-2xl bg-surface-hover border border-border text-xs text-muted text-center">
                  {reportData?.message || "No question-level details returned."}
                </div>
              ) : (
                questions.map((q, idx) => {
                  // Auto-matched classified/quiz shape vs Past Paper shape
                  if (q.paper_info !== undefined || q.matched !== undefined) {
                    const matched = Boolean(q.matched);
                    const g = q.grading || {};
                    const awarded = g.student_marks_awarded ?? 0;
                    const avail = g.total_marks_available ?? q.paper_info?.total_marks ?? 0;
                    const parts: any[] = Array.isArray(g.parts_grading) ? g.parts_grading : [];

                    return (
                      <div
                        key={idx}
                        className="p-4 rounded-2xl bg-background border border-border/80 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-extrabold text-foreground">
                                {q.source_file || `Page ${idx + 1}`}
                              </span>
                              {matched ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                  Matched ({q.confidence}%)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                  Unmatched ({q.confidence || 0}%)
                                </span>
                              )}
                            </div>

                            {matched && q.paper_info && (
                              <p className="text-[11px] font-bold text-primary mt-1">
                                Source: {q.paper_info.paper_title || q.paper_info.subject_code} · {q.paper_info.session} · Q{q.paper_info.question_number} ({q.paper_info.chapter_title})
                              </p>
                            )}
                            {!matched && q.message && (
                              <p className="text-[11px] text-muted mt-1">{q.message}</p>
                            )}
                          </div>

                          {matched && (
                            <span className="px-3 py-1 rounded-full bg-secondary text-white text-xs font-extrabold shrink-0">
                              {awarded} / {avail} pts
                            </span>
                          )}
                        </div>

                        {g.question_feedback && (
                          <p className="text-xs text-muted leading-relaxed">{g.question_feedback}</p>
                        )}

                        {parts.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {parts.map((pt, pIdx) => (
                              <div
                                key={pIdx}
                                className="p-2.5 rounded-xl bg-surface border border-border/60 text-[11px]"
                              >
                                <div className="flex items-center justify-between font-bold text-foreground mb-0.5">
                                  <span>Part {pt.part_label || pIdx + 1}</span>
                                  <span className="text-primary">
                                    {pt.marks_awarded ?? 0}/{pt.marks_available ?? 0}
                                  </span>
                                </div>
                                {pt.feedback && <p className="text-muted leading-snug">{pt.feedback}</p>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  // Past Paper shape
                  const parts: any[] = Array.isArray(q.parts) ? q.parts : [];
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-background border border-border/80 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-extrabold text-foreground">
                            Question {q.question_number}
                          </span>
                          {q.chapter_title && (
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                              {q.chapter_title}
                            </span>
                          )}
                        </div>
                        <span className="px-3 py-1 rounded-full bg-secondary text-white text-xs font-extrabold">
                          {q.marks_awarded ?? 0} / {q.total_marks ?? 0} pts
                        </span>
                      </div>

                      {q.examiner_feedback && (
                        <p className="text-xs text-muted leading-relaxed">{q.examiner_feedback}</p>
                      )}

                      {parts.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {parts.map((pt, pIdx) => (
                            <div
                              key={pIdx}
                              className="p-2.5 rounded-xl bg-surface border border-border/60 text-[11px]"
                            >
                              <div className="flex items-center justify-between font-bold text-foreground mb-0.5">
                                <span>Part {pt.part_label || pt.label || pIdx + 1}</span>
                                <span className="text-primary">
                                  {pt.marks_awarded ?? 0}/{pt.marks_available ?? pt.marks ?? 0}
                                </span>
                              </div>
                              {(pt.feedback || pt.comment) && (
                                <p className="text-muted leading-snug">{pt.feedback || pt.comment}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Teacher Review & Override (only for queued DB submissions) */}
            {submissionId && (
              <div className="p-4 rounded-3xl bg-surface-hover border border-border/80 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                  Teacher Review &amp; Score Override
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-muted mb-1">
                      Final Marks (out of {totalAvailable})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalAvailable}
                      value={overrideScore}
                      onChange={(e) => setOverrideScore(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground outline-hidden focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-muted mb-1">
                      Teacher Feedback
                    </label>
                    <input
                      type="text"
                      placeholder="Add personal feedback for the student..."
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-full border border-border text-xs font-bold text-muted hover:text-foreground cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSaveReview}
                    className="px-5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-2"
                  >
                    {isSaving ? <CatLoader inline size="sm" text="Saving..." /> : <span>Approve &amp; Mark Reviewed</span>}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
