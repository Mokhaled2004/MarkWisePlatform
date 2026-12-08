"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { TrackedMistake } from "@/lib/mistakeCategorizer";

interface MistakeActionModalProps {
  mistake: TrackedMistake | null;
  onClose: () => void;
}

export function MistakeActionModal({ mistake, onClose }: MistakeActionModalProps) {
  return (
    <AnimatePresence>
      {mistake && (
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
            transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
            className="relative w-full max-w-lg bg-surface rounded-4xl border border-border/80 shadow-2xl p-6 sm:p-7 z-10 max-h-[90vh] overflow-y-auto no-scrollbar space-y-5"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="pr-10">
              <div className="flex items-center gap-2 mb-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    mistake.actionPlan.priority === "CRITICAL"
                      ? "bg-rose-500/15 text-rose-600"
                      : mistake.actionPlan.priority === "HIGH"
                      ? "bg-primary/15 text-primary"
                      : "bg-secondary-light text-secondary"
                  }`}
                >
                  {mistake.actionPlan.priority} Priority
                </span>
                <span className="text-[11px] font-bold text-emerald-600">
                  {mistake.actionPlan.estimatedRecovery}
                </span>
              </div>
              <h2 className="text-xl font-extrabold text-foreground">{mistake.categoryLabel}</h2>
              <p className="text-xs text-muted mt-1">{mistake.actionPlan.goal}</p>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Recovery Steps</p>
              {mistake.actionPlan.steps.map((step, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-2xl bg-background border border-border/80 flex items-start gap-3"
                >
                  <span className="w-6 h-6 rounded-full bg-secondary text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <p className="text-xs text-foreground/90 leading-relaxed pt-0.5">{step}</p>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
