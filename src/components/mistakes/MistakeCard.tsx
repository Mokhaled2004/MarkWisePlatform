"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { TrackedMistake } from "@/lib/mistakeCategorizer";
import { Highlight, TYPE_LABELS } from "./types";

interface MistakeCardProps {
  mistake: TrackedMistake;
  isExpanded: boolean;
  isConquered: boolean;
  isStudent: boolean;
  searchQuery: string;
  onToggleExpand: () => void;
  onToggleConquered: () => void;
  onOpenPlan: () => void;
}

export function MistakeCard({
  mistake: m,
  isExpanded,
  isConquered,
  isStudent,
  searchQuery,
  onToggleExpand,
  onToggleConquered,
  onOpenPlan,
}: MistakeCardProps) {
  return (
    <div className="bg-surface rounded-3xl border border-border/80 shadow-2xs overflow-hidden transition-all">
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-surface-hover/40 transition-colors cursor-pointer"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                m.status === "REPEATED"
                  ? "bg-rose-500/15 text-rose-600"
                  : m.status === "CONQUERED"
                  ? "bg-emerald-500/15 text-emerald-600"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              }`}
            >
              {m.status === "REPEATED"
                ? `Repeated (${m.occurrenceCount}x)`
                : m.status === "CONQUERED"
                ? "Conquered"
                : "Monitored"}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
              {m.unitTitle}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
              {TYPE_LABELS[m.assignmentType] || m.assignmentType}
            </span>
            {!isStudent && (
              <span className="px-2.5 py-0.5 rounded-full bg-surface-hover border border-border text-[10px] font-bold text-foreground">
                <Highlight text={m.studentName} q={searchQuery} />
              </span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-foreground">
            <Highlight text={m.categoryLabel} q={searchQuery} />
          </h3>
          <p className="text-xs text-muted">
            {m.paperTitle} ·{" "}
            <span className="font-bold text-foreground">
              Q{m.questionNumber} {m.partLabel}
            </span>
            {m.detectedAt && ` · ${m.detectedAt}`}
            {m.progressNote && (
              <span className={`ml-2 font-bold ${m.status === "CONQUERED" ? "text-emerald-600" : "text-rose-600"}`}>
                · {m.progressNote}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-600 text-xs font-extrabold">
            -{m.marksLost} / {m.marksAvailable} pts
          </span>
          <span
            className={`w-8 h-8 rounded-full border border-border flex items-center justify-center transition-transform ${
              isExpanded ? "rotate-180 bg-secondary text-white border-secondary" : "bg-surface-hover text-muted"
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 pt-3 border-t border-border/60 bg-background/40 space-y-4">
              <div className={`grid grid-cols-1 ${m.goldenRule ? "md:grid-cols-2" : ""} gap-3`}>
                <div className="p-3.5 rounded-2xl bg-surface border border-border/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                      Examiner Breakdown
                    </p>
                    {m.markPoints && m.markPoints.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.markPoints.map((mp, idx) => (
                          <span
                            key={`${mp.code}-${idx}`}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                              mp.awarded
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/25"
                                : "bg-rose-500/10 text-rose-600 border-rose-500/25"
                            }`}
                          >
                            {mp.badge} {mp.awarded ? "✓" : "✗"}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {m.markPoints && m.markPoints.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-border/50">
                      {m.markPoints.map((mp, idx) => (
                        <div key={`detail-${mp.code}-${idx}`} className="flex items-start gap-2 text-xs">
                          <span
                            className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                              mp.awarded
                                ? "bg-emerald-500/15 text-emerald-700"
                                : "bg-rose-500/15 text-rose-600"
                            }`}
                          >
                            {mp.badge}
                          </span>
                          <span className="text-foreground/85 leading-relaxed">
                            {mp.reason || (mp.awarded ? "Awarded" : "Mark not awarded")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.examinerReason && (
                    <p className="text-xs text-foreground/90 leading-relaxed pt-1 border-t border-border/40">
                      {m.examinerReason}
                    </p>
                  )}
                </div>

                {m.goldenRule && (
                  <div className="p-3.5 rounded-2xl bg-primary/5 border border-primary/20">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary mb-1">
                      Golden Rule
                    </p>
                    <p className="text-xs text-foreground/90 leading-relaxed">{m.goldenRule}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={onToggleConquered}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    isConquered
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-surface hover:bg-surface-hover text-foreground border-border"
                  }`}
                >
                  {isConquered ? "Marked as Conquered" : "Mark as Conquered"}
                </button>
                <button
                  type="button"
                  onClick={onOpenPlan}
                  className="px-5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
                >
                  View Action Plan →
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
