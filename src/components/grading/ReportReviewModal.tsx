"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";
import { useToast } from "@/lib/context/NotificationContext";
import { useAuth } from "@/lib/context/AuthContext";
import { fetchSyllabusLookupMaps, resolveSyllabusTopicName, type SyllabusLookupMaps } from "@/lib/syllabus-lookup";
import { InlineMarkPills } from "@/components/grading/InlineMarkPills";
import { VoiceNoteControl, type QuestionVoiceNote } from "@/components/grading/VoiceNoteControl";

function gradeFromPct(pctNum: number): string {
  return pctNum >= 90
    ? "A*"
    : pctNum >= 80
    ? "A"
    : pctNum >= 70
    ? "B"
    : pctNum >= 60
    ? "C"
    : pctNum >= 50
    ? "D"
    : "U";
}

function recomputeReportTotals(reportObj: Record<string, any>, fallbackTotalAvail: number): Record<string, any> {
  const next = { ...reportObj };
  const qs: any[] = Array.isArray(next.questions) ? next.questions.map((q) => ({ ...q })) : [];
  let sumAwarded = 0;

  for (const q of qs) {
    if (q.paper_info !== undefined || q.matched !== undefined) {
      const g = { ...(q.grading || {}) };
      if (Array.isArray(g.parts_grading) && g.parts_grading.length > 0) {
        g.parts_grading = g.parts_grading.map((pt: any) => ({ ...pt }));
        g.student_marks_awarded = g.parts_grading.reduce(
          (acc: number, pt: any) => acc + Number(pt.marks_awarded ?? 0),
          0
        );
      }
      q.grading = g;
      sumAwarded += Number(g.student_marks_awarded ?? 0);
    } else {
      if (Array.isArray(q.parts) && q.parts.length > 0) {
        q.parts = q.parts.map((pt: any) => ({ ...pt }));
        q.marks_awarded = q.parts.reduce(
          (acc: number, pt: any) => acc + Number(pt.marks_awarded ?? 0),
          0
        );
      }
      sumAwarded += Number(q.marks_awarded ?? 0);
    }
  }

  const avail = Math.max(1, Number(next.total_marks_available || fallbackTotalAvail || 75));
  const pctNum = Math.round((sumAwarded / avail) * 100);
  next.questions = qs;
  next.total_marks_awarded = sumAwarded;
  next.percentage = `${pctNum}%`;
  next.grade = gradeFromPct(pctNum);
  return next;
}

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
  const { isTeacher } = useAuth();
  const [overrideScore, setOverrideScore] = useState<string>("");
  const [feedback, setFeedback] = useState<string>("");
  const [draftReport, setDraftReport] = useState<Record<string, any> | null>(null);
  const [hasQuestionEdits, setHasQuestionEdits] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [syllabusMaps, setSyllabusMaps] = useState<SyllabusLookupMaps | null>(null);

  const canEdit = Boolean(submissionId && isTeacher);

  useEffect(() => {
    setOverrideScore(
      teacherScoreOverride !== null && teacherScoreOverride !== undefined
        ? String(teacherScoreOverride)
        : String(totalAwarded)
    );
    setFeedback(teacherFeedback || "");
    setDraftReport(reportData ? JSON.parse(JSON.stringify(reportData)) : null);
    setHasQuestionEdits(false);
    setEditingKey(null);
    if (isOpen) {
      const code = String(reportData?.paper_code || reportData?.subject_code || "WST01");
      fetchSyllabusLookupMaps(code).then((maps) => {
        if (maps) setSyllabusMaps(maps);
      });
    }
  }, [teacherScoreOverride, teacherFeedback, totalAwarded, reportData, isOpen]);

  const updatePartField = (
    qIdx: number,
    pIdx: number,
    isAuto: boolean,
    patch: { marks_awarded?: number; feedback?: string }
  ) => {
    setDraftReport((prev) => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      const cloned = JSON.parse(JSON.stringify(prev));
      const q = cloned.questions[qIdx];
      if (!q) return prev;
      const partsArr = isAuto ? q.grading?.parts_grading : q.parts;
      if (!Array.isArray(partsArr) || !partsArr[pIdx]) return prev;

      const part = partsArr[pIdx];
      const maxM = Number(part.marks_available ?? part.marks ?? 999);
      if (patch.marks_awarded !== undefined && !Number.isNaN(patch.marks_awarded)) {
        part.marks_awarded = Math.max(0, Math.min(maxM, patch.marks_awarded));
      }
      if (patch.feedback !== undefined) {
        part.feedback = patch.feedback;
        if ("comment" in part) part.comment = patch.feedback;
        part.teacher_edited = true;
      }

      const recomputed = recomputeReportTotals(cloned, totalAvailable);
      setOverrideScore(String(recomputed.total_marks_awarded ?? 0));
      setHasQuestionEdits(true);
      return recomputed;
    });
  };

  const updateQuestionField = (
    qIdx: number,
    isAuto: boolean,
    patch: { marks_awarded?: number; feedback?: string }
  ) => {
    setDraftReport((prev) => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      const cloned = JSON.parse(JSON.stringify(prev));
      const q = cloned.questions[qIdx];
      if (!q) return prev;

      if (isAuto) {
        q.grading = q.grading || {};
        const maxM = Number(q.grading.total_marks_available ?? q.paper_info?.total_marks ?? 999);
        if (patch.marks_awarded !== undefined && !Number.isNaN(patch.marks_awarded)) {
          q.grading.student_marks_awarded = Math.max(0, Math.min(maxM, patch.marks_awarded));
        }
        if (patch.feedback !== undefined) {
          q.grading.question_feedback = patch.feedback;
        }
      } else {
        const maxM = Number(q.total_marks ?? 999);
        if (patch.marks_awarded !== undefined && !Number.isNaN(patch.marks_awarded)) {
          q.marks_awarded = Math.max(0, Math.min(maxM, patch.marks_awarded));
        }
        if (patch.feedback !== undefined) {
          q.examiner_feedback = patch.feedback;
        }
      }

      const recomputed = recomputeReportTotals(cloned, totalAvailable);
      setOverrideScore(String(recomputed.total_marks_awarded ?? 0));
      setHasQuestionEdits(true);
      return recomputed;
    });
  };

  const toggleMarkPoint = (qIdx: number, pIdx: number, isAuto: boolean, mpIdx: number) => {
    setDraftReport((prev) => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      const cloned = JSON.parse(JSON.stringify(prev));
      const q = cloned.questions[qIdx];
      if (!q) return prev;
      const partsArr = isAuto ? q.grading?.parts_grading : q.parts;
      if (!Array.isArray(partsArr) || !partsArr[pIdx]) return prev;

      const part = partsArr[pIdx];
      const mps = Array.isArray(part.mark_points_awarded) ? part.mark_points_awarded : [];
      if (!mps[mpIdx]) return prev;
      mps[mpIdx].awarded = !Boolean(mps[mpIdx].awarded);
      part.teacher_edited = true;

      const maxM = Number(part.marks_available ?? part.marks ?? 999);
      const summed = mps.reduce((acc: number, mp: any) => {
        if (!mp?.awarded) return acc;
        const m = String(mp?.code || "").match(/(\d+)$/);
        return acc + (m ? Number(m[1]) : 1);
      }, 0);
      part.marks_awarded = Math.max(0, Math.min(maxM, summed));

      const recomputed = recomputeReportTotals(cloned, totalAvailable);
      setOverrideScore(String(recomputed.total_marks_awarded ?? 0));
      setHasQuestionEdits(true);
      return recomputed;
    });
  };

  const updateQuestionVoiceNote = (qIdx: number, nextNote: QuestionVoiceNote | null) => {
    setDraftReport((prev) => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      const cloned = JSON.parse(JSON.stringify(prev));
      if (!cloned.questions[qIdx]) return prev;
      if (nextNote) {
        cloned.questions[qIdx].voice_note = nextNote;
      } else {
        delete cloned.questions[qIdx].voice_note;
      }
      return cloned;
    });
    onSaved?.();
  };

  const downloadProtectedPdf = async (url: string, fallbackName: string) => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Failed to download PDF" }));
        throw new Error(err.error || "Failed to download PDF");
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
    } catch (err: unknown) {
      toast.error("Download Failed", err instanceof Error ? err.message : "Could not download PDF.");
    }
  };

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

      const payloadReport = draftReport
        ? {
            ...draftReport,
            teacher_feedback: feedback,
          }
        : undefined;

      const res = await fetch(`/api/reports`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          id: submissionId,
          teacher_score_override: overrideScore !== "" ? Number(overrideScore) : null,
          teacher_feedback: feedback,
          submission_status: "REVIEWED",
          ...(hasQuestionEdits && payloadReport ? { report_data: payloadReport } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save review");
      }
      toast.success("Review Saved", `${studentName}'s paper and question adjustments saved.`);
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      toast.error("Save Failed", err instanceof Error ? err.message : "Could not save review.");
    } finally {
      setIsSaving(false);
    }
  };

  const activeReport = draftReport || reportData;
  const isAutoMode = activeReport?.grading_mode === "auto" || (Array.isArray(activeReport?.questions) && activeReport.questions[0]?.paper_info !== undefined);
  const questions: any[] = Array.isArray(activeReport?.questions) ? activeReport.questions : [];
  const strengths: string[] = Array.isArray(activeReport?.strengths_summary) ? activeReport.strengths_summary : [];
  const improvements: string[] = Array.isArray(activeReport?.improvement_summary) ? activeReport.improvement_summary : [];

  const displayAwarded = hasQuestionEdits
    ? Number(activeReport?.total_marks_awarded ?? totalAwarded)
    : overrideScore !== "" && !Number.isNaN(Number(overrideScore))
    ? Number(overrideScore)
    : totalAwarded;
  const displayPctNum = Math.round((displayAwarded / Math.max(1, totalAvailable)) * 100);
  const displayPct = hasQuestionEdits || Number(overrideScore) !== totalAwarded ? `${displayPctNum}%` : percentage;
  const displayGrade = hasQuestionEdits || Number(overrideScore) !== totalAwarded ? gradeFromPct(displayPctNum) : grade;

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
                  <button
                    type="button"
                    onClick={() =>
                      downloadProtectedPdf(
                        `/api/reports/${encodeURIComponent(submissionId)}/parent-pdf`,
                        `${studentName.replace(/\s+/g, "_")}_Parent_Report.pdf`
                      )
                    }
                    className="px-3.5 py-2 rounded-full bg-primary hover:bg-primary/90 text-white text-xs font-extrabold shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
                    title="Simple 1-page Parent Summary PDF"
                  >
                    <span>Parent PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadProtectedPdf(
                        `/api/reports/${encodeURIComponent(submissionId)}/pdf`,
                        `${studentName.replace(/\s+/g, "_")}_Diagnostic_Report.pdf`
                      )
                    }
                    className="px-3.5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Full PDF</span>
                  </button>
                </div>
              )}
            </div>

            {/* Score Banner */}
            <div className="grid grid-cols-3 gap-3 p-4 rounded-3xl bg-secondary text-white shadow-md">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Marks</p>
                <p className="text-xl sm:text-2xl font-black mt-0.5">
                  {displayAwarded} <span className="text-sm font-semibold text-white/60">/ {totalAvailable}</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Percentage</p>
                <p className="text-xl sm:text-2xl font-black text-primary mt-0.5">{displayPct}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Grade</p>
                <p className="text-xl sm:text-2xl font-black mt-0.5">{displayGrade}</p>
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
                                Source: {q.paper_info.paper_title || q.paper_info.subject_code} · {q.paper_info.session} · Q{q.paper_info.question_number} ({resolveSyllabusTopicName(q.paper_info.chapter_title, q.paper_info.subject_code, syllabusMaps)})
                              </p>
                            )}
                            {!matched && q.message && (
                              <p className="text-[11px] text-muted mt-1">{q.message}</p>
                            )}
                          </div>

                          {matched && (
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-3 py-1 rounded-full bg-secondary text-white text-xs font-extrabold">
                                {awarded} / {avail} pts
                              </span>
                              {canEdit && parts.length === 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingKey(editingKey === `q-${idx}` ? null : `q-${idx}`)
                                  }
                                  className="px-2.5 py-1 rounded-full bg-surface border border-border text-[10px] font-bold text-foreground hover:border-primary cursor-pointer"
                                >
                                  {editingKey === `q-${idx}` ? "Done" : "Edit"}
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {canEdit && editingKey === `q-${idx}` && (
                          <div className="p-3 rounded-xl bg-surface border border-primary/30 space-y-2">
                            <div className="flex items-center gap-3">
                              <label className="text-[11px] font-bold text-muted shrink-0">
                                Marks (0–{avail}):
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={avail}
                                value={awarded}
                                onChange={(e) =>
                                  updateQuestionField(idx, true, { marks_awarded: Number(e.target.value) })
                                }
                                className="w-20 px-2.5 py-1 rounded-lg bg-background border border-border text-xs font-bold text-foreground"
                              />
                            </div>
                            <textarea
                              rows={2}
                              placeholder="Reason for mark change / examiner note..."
                              value={g.question_feedback || ""}
                              onChange={(e) =>
                                updateQuestionField(idx, true, { feedback: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-xl bg-background border border-border text-xs text-foreground"
                            />
                          </div>
                        )}

                        {g.question_feedback && editingKey !== `q-${idx}` && (
                          <p className="text-xs text-muted leading-relaxed">{g.question_feedback}</p>
                        )}

                        {parts.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {parts.map((pt, pIdx) => {
                              const pKey = `q-${idx}-p-${pIdx}`;
                              const isEditingPart = canEdit && editingKey === pKey;
                              const maxPart = Number(pt.marks_available ?? 0);
                              return (
                                <div
                                  key={pIdx}
                                  className="p-2.5 rounded-xl bg-surface border border-border/60 text-[11px]"
                                >
                                  <div className="flex items-center justify-between font-bold text-foreground mb-0.5 gap-2">
                                    <span>Part {pt.part_label || pIdx + 1}</span>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-primary">
                                        {pt.marks_awarded ?? 0}/{maxPart}
                                      </span>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={() => setEditingKey(isEditingPart ? null : pKey)}
                                          className="px-2 py-0.5 rounded-full bg-background border border-border text-[10px] font-bold text-muted hover:text-foreground cursor-pointer"
                                        >
                                          {isEditingPart ? "Done" : "Edit"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  {isEditingPart ? (
                                    <div className="mt-2 space-y-1.5">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-bold text-muted">Marks:</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={maxPart}
                                          value={pt.marks_awarded ?? 0}
                                          onChange={(e) =>
                                            updatePartField(idx, pIdx, true, {
                                              marks_awarded: Number(e.target.value),
                                            })
                                          }
                                          className="w-16 px-2 py-0.5 rounded-lg bg-background border border-border text-xs font-bold text-foreground"
                                        />
                                        <span className="text-[10px] text-muted">/ {maxPart}</span>
                                      </div>
                                      <textarea
                                        rows={2}
                                        placeholder="Reason for grade change..."
                                        value={pt.feedback || ""}
                                        onChange={(e) =>
                                          updatePartField(idx, pIdx, true, { feedback: e.target.value })
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] text-foreground"
                                      />
                                    </div>
                                  ) : (
                                    pt.feedback && <p className="text-muted leading-snug">{pt.feedback}</p>
                                  )}
                                  <InlineMarkPills
                                    markPoints={pt.mark_points_awarded}
                                    canEdit={canEdit}
                                    onToggleMarkPoint={(mpIdx) => toggleMarkPoint(idx, pIdx, true, mpIdx)}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <VoiceNoteControl
                          submissionId={submissionId}
                          questionIndex={idx}
                          voiceNote={q.voice_note}
                          canEdit={canEdit}
                          onChange={(nextNote) => updateQuestionVoiceNote(idx, nextNote)}
                        />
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
                              {resolveSyllabusTopicName(q.chapter_title, draftReport?.paper_code || draftReport?.subject_code, syllabusMaps)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-3 py-1 rounded-full bg-secondary text-white text-xs font-extrabold">
                            {q.marks_awarded ?? 0} / {q.total_marks ?? 0} pts
                          </span>
                          {canEdit && parts.length === 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingKey(editingKey === `pp-${idx}` ? null : `pp-${idx}`)
                              }
                              className="px-2.5 py-1 rounded-full bg-surface border border-border text-[10px] font-bold text-foreground hover:border-primary cursor-pointer"
                            >
                              {editingKey === `pp-${idx}` ? "Done" : "Edit"}
                            </button>
                          )}
                        </div>
                      </div>

                      {canEdit && editingKey === `pp-${idx}` && (
                        <div className="p-3 rounded-xl bg-surface border border-primary/30 space-y-2">
                          <div className="flex items-center gap-3">
                            <label className="text-[11px] font-bold text-muted shrink-0">
                              Marks (0–{q.total_marks ?? 0}):
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={q.total_marks ?? 0}
                              value={q.marks_awarded ?? 0}
                              onChange={(e) =>
                                updateQuestionField(idx, false, { marks_awarded: Number(e.target.value) })
                              }
                              className="w-20 px-2.5 py-1 rounded-lg bg-background border border-border text-xs font-bold text-foreground"
                            />
                          </div>
                          <textarea
                            rows={2}
                            placeholder="Reason for mark change / examiner note..."
                            value={q.examiner_feedback || ""}
                            onChange={(e) =>
                              updateQuestionField(idx, false, { feedback: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded-xl bg-background border border-border text-xs text-foreground"
                          />
                        </div>
                      )}

                      {q.examiner_feedback && editingKey !== `pp-${idx}` && (
                        <p className="text-xs text-muted leading-relaxed">{q.examiner_feedback}</p>
                      )}

                      {parts.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {parts.map((pt, pIdx) => {
                            const pKey = `pp-${idx}-p-${pIdx}`;
                            const isEditingPart = canEdit && editingKey === pKey;
                            const maxPart = Number(pt.marks_available ?? pt.marks ?? 0);
                            const currentReason = pt.feedback || pt.comment || "";
                            return (
                              <div
                                key={pIdx}
                                className="p-2.5 rounded-xl bg-surface border border-border/60 text-[11px]"
                              >
                                <div className="flex items-center justify-between font-bold text-foreground mb-0.5 gap-2">
                                  <span>Part {pt.part_label || pt.label || pIdx + 1}</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-primary">
                                      {pt.marks_awarded ?? 0}/{maxPart}
                                    </span>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingKey(isEditingPart ? null : pKey)}
                                        className="px-2 py-0.5 rounded-full bg-background border border-border text-[10px] font-bold text-muted hover:text-foreground cursor-pointer"
                                      >
                                        {isEditingPart ? "Done" : "Edit"}
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {isEditingPart ? (
                                  <div className="mt-2 space-y-1.5">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] font-bold text-muted">Marks:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={maxPart}
                                        value={pt.marks_awarded ?? 0}
                                        onChange={(e) =>
                                          updatePartField(idx, pIdx, false, {
                                            marks_awarded: Number(e.target.value),
                                          })
                                        }
                                        className="w-16 px-2 py-0.5 rounded-lg bg-background border border-border text-xs font-bold text-foreground"
                                      />
                                      <span className="text-[10px] text-muted">/ {maxPart}</span>
                                    </div>
                                    <textarea
                                      rows={2}
                                      placeholder="Reason for grade change..."
                                      value={currentReason}
                                      onChange={(e) =>
                                        updatePartField(idx, pIdx, false, { feedback: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] text-foreground"
                                    />
                                  </div>
                                ) : (
                                  currentReason && (
                                    <p className="text-muted leading-snug">{currentReason}</p>
                                  )
                                )}
                                <InlineMarkPills
                                  markPoints={pt.mark_points_awarded}
                                  canEdit={canEdit}
                                  onToggleMarkPoint={(mpIdx) => toggleMarkPoint(idx, pIdx, false, mpIdx)}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <VoiceNoteControl
                        submissionId={submissionId}
                        questionIndex={idx}
                        voiceNote={q.voice_note}
                        canEdit={canEdit}
                        onChange={(nextNote) => updateQuestionVoiceNote(idx, nextNote)}
                      />
                    </div>
                  );
                })
              )}
            </div>

            {/* Teacher Review & Override (only for queued DB submissions & teachers) */}
            {canEdit && (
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
                      Teacher Feedback / Note for Parents
                    </label>
                    <input
                      type="text"
                      placeholder="Add personal feedback & parent note..."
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
