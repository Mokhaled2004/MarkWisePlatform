"use client";

import { useState, useMemo } from "react";
import { computeQuestionHeatmap, type InsightsSubmissionLike } from "@/lib/grading-insights";

interface QuestionHeatmapStripProps {
  items: InsightsSubmissionLike[];
  onSelectQuestion: (questionNumber: number) => void;
}

export function QuestionHeatmapStrip({ items, onSelectQuestion }: QuestionHeatmapStripProps) {
  const [expanded, setExpanded] = useState(false);
  const cells = useMemo(() => computeQuestionHeatmap(items), [items]);

  if (cells.length === 0) return null;

  return (
    <div className="px-5 py-2.5 border-b border-border/60 bg-background/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-2 text-[11px] font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <span>Question Heatmap ({cells.length} Qs)</span>
          <span className="text-[10px] font-medium text-muted">
            {expanded ? "Hide" : "Click a question to grade/review across class"}
          </span>
          <svg
            className={`w-3.5 h-3.5 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {!expanded && (
          <div className="flex flex-wrap items-center gap-1">
            {cells.map((c) => {
              const tone =
                c.avgPct >= 75
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                  : c.avgPct >= 50
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25"
                  : "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25";
              return (
                <button
                  key={c.questionNumber}
                  type="button"
                  onClick={() => onSelectQuestion(c.questionNumber)}
                  title={`Q${c.questionNumber}: Avg ${c.avgAwarded}/${c.avgAvailable} (${c.avgPct}%) across ${c.attemptCount} paper(s) — click to review side-by-side`}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border transition-transform hover:scale-105 cursor-pointer ${tone}`}
                >
                  Q{c.questionNumber} · {c.avgPct}%
                </button>
              );
            })}
          </div>
        )}
      </div>

      {expanded && (
        <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          {cells.map((c) => {
            const tone =
              c.avgPct >= 75
                ? "border-emerald-500/30 bg-emerald-500/10"
                : c.avgPct >= 50
                ? "border-amber-500/30 bg-amber-500/10"
                : "border-rose-500/30 bg-rose-500/10";
            const textTone =
              c.avgPct >= 75
                ? "text-emerald-700 dark:text-emerald-300"
                : c.avgPct >= 50
                ? "text-amber-700 dark:text-amber-300"
                : "text-rose-700 dark:text-rose-300";
            return (
              <button
                key={c.questionNumber}
                type="button"
                onClick={() => onSelectQuestion(c.questionNumber)}
                className={`p-2.5 rounded-2xl border text-left transition-all hover:shadow-xs hover:scale-[1.02] cursor-pointer ${tone}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-foreground">Q{c.questionNumber}</span>
                  <span className={`text-xs font-black ${textTone}`}>{c.avgPct}%</span>
                </div>
                <p className="text-[10px] text-muted mt-0.5">
                  Avg {c.avgAwarded} / {c.avgAvailable} ({c.attemptCount})
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
