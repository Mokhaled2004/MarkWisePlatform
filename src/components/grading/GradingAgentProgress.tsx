"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";

export interface FailedSubmissionItem {
  submission_id: string;
  student_name: string;
  error: string;
}

export interface GradingAgentRun {
  id: string;
  title: string;
  subtitle?: string;
  steps: string[];
  activeStep: number;
  status: "running" | "done" | "error" | "cancelled";
  errorMessage?: string;
  startedAt: number;
  finishedAt?: number;
  stepDurations: Record<number, number>;
  batchCurrent?: number;
  batchTotal?: number;
  currentStudent?: string;
  gradedCount?: number;
  deferredItems?: FailedSubmissionItem[];
  failedItems?: FailedSubmissionItem[];
  retryContext?: {
    assignmentId?: string;
    assignmentTitle: string;
    assignmentType: string;
    hasQuestionCache: boolean;
    paperTitle?: string;
  };
}

interface GradingAgentProgressProps {
  run: GradingAgentRun | null;
  onDismiss: () => void;
  onCancel: () => void;
  onRetryFailed?: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatStepMs(ms: number): string {
  if (ms < 1000) return `${Math.max(100, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function GradingAgentProgress({
  run,
  onDismiss,
  onCancel,
  onRetryFailed,
}: GradingAgentProgressProps) {
  const [minimized, setMinimized] = useState(false);
  const [now, setNow] = useState<number>(0);

  useEffect(() => {
    if (!run) return;
    setNow(Date.now());
    if (run.status !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [run]);

  if (!run) return null;

  const elapsedMs = Math.max(0, (run.finishedAt ?? (now || run.startedAt)) - run.startedAt);
  const remainingCount =
    run.status === "done"
      ? 0
      : Math.max(1, run.steps.length - run.activeStep);

  const hasPartialFailures = Boolean(run.failedItems && run.failedItems.length > 0);
  const hasDeferred = Boolean(run.deferredItems && run.deferredItems.length > 0);

  const headerLabel =
    run.status === "done"
      ? hasPartialFailures
        ? `Done (${run.failedItems!.length} failed)`
        : hasDeferred
        ? "Still cooking in background"
        : "Grading complete"
      : run.status === "cancelled"
      ? "Grading cancelled"
      : run.status === "error"
      ? "Grading paused"
      : `${remainingCount} step${remainingCount === 1 ? "" : "s"} left`;

  const currentStepText =
    run.status === "done"
      ? run.steps[run.steps.length - 1]
      : run.steps[Math.min(run.activeStep, run.steps.length - 1)] || "Processing...";

  const showBatch = Boolean(run.batchTotal && run.batchTotal > 1);
  const batchPct =
    showBatch && run.batchTotal
      ? Math.min(100, Math.round(((run.batchCurrent || 0) / run.batchTotal) * 100))
      : 0;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.96 }}
        transition={{ duration: 0.2 }}
        className="fixed bottom-5 right-5 z-50"
      >
        {minimized ? (
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-surface border border-border/90 shadow-xl text-xs font-semibold text-foreground hover:bg-surface-hover transition-all cursor-pointer"
          >
            {run.status === "running" ? (
              <CatLoader inline size={22} speed={2} />
            ) : run.status === "done" && !hasPartialFailures ? (
              <span className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.8} d="M5 13l4 4L19 7" />
                </svg>
              </span>
            ) : (
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            )}
            <span className="max-w-[170px] truncate">
              {showBatch && run.currentStudent && run.status === "running"
                ? `${run.batchCurrent}/${run.batchTotal} · ${run.currentStudent}`
                : currentStepText}
            </span>
            <span className="text-[11px] font-mono font-bold text-muted">
              {formatElapsed(elapsedMs)}
            </span>
          </button>
        ) : (
          <div className="w-[332px] sm:w-[360px] rounded-2xl bg-surface border border-border/80 shadow-2xl p-4 space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {run.status === "running" ? (
                  <CatLoader inline size={24} speed={2} />
                ) : run.status === "done" && !hasPartialFailures && !hasDeferred ? (
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                ) : run.status === "done" && !hasPartialFailures && hasDeferred ? (
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6v6l4 2" />
                    </svg>
                  </span>
                ) : (
                  <span className="w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0">
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-foreground leading-tight">{headerLabel}</p>
                    <span className="text-[10px] font-mono font-bold text-muted bg-background px-1.5 py-0.5 rounded-md border border-border/60">
                      {formatElapsed(elapsedMs)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted truncate">
                    {run.title}
                    {run.subtitle ? ` · ${run.subtitle}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {run.status === "running" && (
                  <button
                    type="button"
                    onClick={onCancel}
                    title="Cancel grading"
                    className="px-2 py-1 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize progress"
                  className="w-6 h-6 rounded-md bg-surface-hover hover:bg-muted-light text-muted hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                >
                  <span className="w-2.5 h-0.5 bg-current rounded-full translate-y-0.5" />
                </button>
                {run.status !== "running" && (
                  <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Dismiss progress"
                    className="w-6 h-6 rounded-md bg-surface-hover hover:bg-muted-light text-muted hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {/* Batch progress strip */}
            {showBatch && (
              <div className="space-y-1.5 px-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-foreground truncate">
                    {run.status === "running" && run.currentStudent
                      ? `Grading ${run.currentStudent}`
                      : `Processed ${run.batchCurrent || 0} of ${run.batchTotal}`}
                  </span>
                  <span className="text-muted font-mono shrink-0">
                    {run.batchCurrent || 0}/{run.batchTotal}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-background overflow-hidden border border-border/60">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${batchPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Steps */}
            <div className="space-y-1.5">
              {run.steps.map((label, idx) => {
                const isDone = run.status === "done" || idx < run.activeStep;
                const isActive = run.status === "running" && idx === run.activeStep;
                const isErrorStep =
                  (run.status === "error" || run.status === "cancelled") && idx === run.activeStep;
                const stepDur = run.stepDurations[idx];

                if (isActive) {
                  return (
                    <motion.div
                      key={label}
                      layout
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-full border border-border bg-background/80 shadow-2xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CatLoader inline size={20} speed={2} />
                        <span className="text-xs font-semibold text-foreground truncate">{label}</span>
                      </div>
                    </motion.div>
                  );
                }

                if (isErrorStep) {
                  return (
                    <div
                      key={label}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-2xl border border-rose-500/40 bg-rose-500/10"
                    >
                      <span className="w-4 h-4 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0">
                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </span>
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 truncate">
                        {label}
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={label} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isDone ? (
                        <span className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                          <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                      ) : (
                        <span className="w-4 h-4 rounded-full border border-dashed border-muted/45 shrink-0" />
                      )}
                      <span
                        className={`text-xs truncate ${
                          isDone ? "text-foreground/75 font-medium" : "text-muted"
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                    {isDone && stepDur !== undefined && (
                      <span className="text-[10px] font-mono text-muted shrink-0">
                        {formatStepMs(stepDur)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Deferred background cooking banner */}
            {hasDeferred && run.deferredItems && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  {run.deferredItems.length} submission{run.deferredItems.length === 1 ? "" : "s"} cooking in background
                </p>
                <div className="max-h-24 overflow-y-auto no-scrollbar space-y-1">
                  {run.deferredItems.map((d) => (
                    <p key={d.submission_id} className="text-[10px] text-amber-800 dark:text-amber-200 truncate">
                      <span className="font-bold">{d.student_name}:</span> {d.error}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Partial failure list + Retry button */}
            {hasPartialFailures && run.failedItems && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    {run.failedItems.length} submission{run.failedItems.length === 1 ? "" : "s"} failed
                  </p>
                  {onRetryFailed && run.retryContext && (
                    <button
                      type="button"
                      onClick={onRetryFailed}
                      className="px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer transition-colors"
                    >
                      Retry Failed
                    </button>
                  )}
                </div>
                <div className="max-h-24 overflow-y-auto no-scrollbar space-y-1">
                  {run.failedItems.map((f) => (
                    <p key={f.submission_id} className="text-[10px] text-rose-700 dark:text-rose-300 truncate">
                      <span className="font-bold">{f.student_name}:</span> {f.error}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {run.status === "error" && run.errorMessage && !hasPartialFailures && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 rounded-xl px-3 py-2">
                {run.errorMessage}
              </p>
            )}
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
