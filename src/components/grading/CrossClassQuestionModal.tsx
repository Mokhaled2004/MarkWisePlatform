"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "@/lib/context/NotificationContext";
import { InlineMarkPills } from "@/components/grading/InlineMarkPills";
import { normalizeReportQuestion, type InsightsSubmissionLike } from "@/lib/grading-insights";

interface CrossClassQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignmentTitle: string;
  questionNumber: number;
  items: InsightsSubmissionLike[];
  onSaved: () => void;
}

export function CrossClassQuestionModal({
  isOpen,
  onClose,
  assignmentTitle,
  questionNumber,
  items,
  onSaved,
}: CrossClassQuestionModalProps) {
  const { toast } = useToast();
  const [savingId, setSavingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const entries = items
    .filter((it) => it.submission_status !== "PENDING_GRADING")
    .map((it) => {
      const qs: any[] = Array.isArray(it.report_data?.questions) ? it.report_data!.questions : [];
      const qIdx = qs.findIndex((rawQ) => normalizeReportQuestion(rawQ).questionNumber === questionNumber);
      if (qIdx < 0) return null;
      const rawQ = qs[qIdx];
      const norm = normalizeReportQuestion(rawQ);
      const isClassified = rawQ?.paper_info !== undefined || rawQ?.matched !== undefined;
      return { item: it, qIdx, rawQ, norm, isClassified };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const handleToggleMark = async (
    entry: (typeof entries)[number],
    pIdx: number,
    mpIdx: number
  ) => {
    setSavingId(`${entry.item.id}-${pIdx}-${mpIdx}`);
    try {
      const cloned = JSON.parse(JSON.stringify(entry.item.report_data || {}));
      const q = cloned.questions?.[entry.qIdx];
      if (!q) return;
      const partsArr = entry.isClassified ? q.grading?.parts_grading : q.parts;
      const part = partsArr?.[pIdx];
      const mp = part?.mark_points_awarded?.[mpIdx];
      if (!mp) return;

      mp.awarded = !Boolean(mp.awarded);
      part.teacher_edited = true;
      const maxM = Number(part.marks_available ?? part.marks ?? 999);
      const summed = (part.mark_points_awarded || []).reduce((acc: number, item: any) => {
        if (!item?.awarded) return acc;
        const m = String(item?.code || "").match(/(\d+)$/);
        return acc + (m ? Number(m[1]) : 1);
      }, 0);
      part.marks_awarded = Math.max(0, Math.min(maxM, summed));

      const res = await fetch(`/api/grading/${encodeURIComponent(entry.item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_data: cloned,
          submission_status: "REVIEWED",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update mark");
      }
      toast.success("Mark Updated", `${entry.item.student_name} · Q${questionNumber} saved.`);
      onSaved();
    } catch (err: unknown) {
      toast.error("Update Failed", err instanceof Error ? err.message : "Could not save mark.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          className="relative w-full max-w-4xl max-h-[88vh] overflow-y-auto bg-surface border border-border rounded-3xl p-5 sm:p-6 shadow-2xl z-50 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/80">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                Grade-by-Question Review
              </span>
              <h2 className="text-lg font-extrabold text-foreground mt-1">
                {assignmentTitle} — Question {questionNumber} ({entries.length} student{entries.length === 1 ? "" : "s"})
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Compare responses side-by-side and click any mark pill (`M1` / `A1` / `B1`) to toggle and save immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-background border border-border text-muted hover:text-foreground flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          {entries.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted">
              No graded responses found for Question {questionNumber}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {entries.map((entry) => {
                const { item, norm } = entry;
                const pct =
                  norm.marksAvailable > 0
                    ? Math.round((norm.marksAwarded / norm.marksAvailable) * 100)
                    : 0;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-background border border-border/80 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-foreground">{item.student_name}</p>
                        {item.candidate_number && (
                          <p className="text-[10px] font-mono text-muted">#{item.candidate_number}</p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                          pct >= 75
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : pct >= 40
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {norm.marksAwarded} / {norm.marksAvailable}
                      </span>
                    </div>

                    {norm.parts.length > 0 ? (
                      <div className="space-y-2">
                        {norm.parts.map((pt: any, pIdx: number) => (
                          <div
                            key={pIdx}
                            className="p-2.5 rounded-xl bg-surface border border-border/60 text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between font-bold text-foreground">
                              <span>Part {pt.part_label || pt.label || pIdx + 1}</span>
                              <span className="text-primary">
                                {pt.marks_awarded ?? 0}/{pt.marks_available ?? pt.marks ?? 0}
                              </span>
                            </div>
                            {pt.student_answer_detected && (
                              <p className="text-[10px] text-muted">
                                <span className="font-bold text-foreground">Ans:</span>{" "}
                                {pt.student_answer_detected}
                              </p>
                            )}
                            {(pt.feedback || pt.comment) && (
                              <p className="text-muted leading-snug">{pt.feedback || pt.comment}</p>
                            )}
                            <InlineMarkPills
                              markPoints={pt.mark_points_awarded}
                              canEdit={savingId === null}
                              onToggleMarkPoint={(mpIdx) => handleToggleMark(entry, pIdx, mpIdx)}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted">
                        {norm.workingSummary || norm.studentAnswer || "No part breakdown."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
