"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "@/lib/context/NotificationContext";
import type { LeaderboardRules } from "@/lib/leaderboard-types";

interface PointRulesModalProps {
  open: boolean;
  onClose: () => void;
  rules: LeaderboardRules;
  onSaved: () => void;
}

export function PointRulesModal({
  open,
  onClose,
  rules,
  onSaved,
}: PointRulesModalProps) {
  const { toast } = useToast();

  const [pointsPerMark, setPointsPerMark] = useState(String(rules.points_per_mark));
  const [pointsPerTask, setPointsPerTask] = useState(String(rules.points_per_task));
  const [highScoreBonus, setHighScoreBonus] = useState(String(rules.high_score_bonus));
  const [pointsPerPresent, setPointsPerPresent] = useState(String(rules.points_per_present));
  const [pointsPerLate, setPointsPerLate] = useState(String(rules.points_per_late));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPointsPerMark(String(rules.points_per_mark));
    setPointsPerTask(String(rules.points_per_task));
    setHighScoreBonus(String(rules.high_score_bonus));
    setPointsPerPresent(String(rules.points_per_present));
    setPointsPerLate(String(rules.points_per_late));
  }, [open, rules]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers,
        body: JSON.stringify({
          points_per_mark: Number(pointsPerMark) || 0,
          points_per_task: Number(pointsPerTask) || 0,
          high_score_bonus: Number(highScoreBonus) || 0,
          points_per_present: Number(pointsPerPresent) || 0,
          points_per_late: Number(pointsPerLate) || 0,
        }),
      });
      if (!res.ok) throw new Error("Failed to save rules");

      toast.success("Point Rules Updated", "Leaderboard standings recalculated.");
      onSaved();
      onClose();
    } catch {
      toast.error("Save Failed", "Could not update point rules.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-lg rounded-3xl bg-surface border border-border p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border/80">
              <div>
                <span className="inline-flex px-2.5 py-0.5 rounded-full bg-primary-light text-primary text-[10px] font-extrabold uppercase tracking-wider border border-primary/20">
                  Leaderboard Scoring
                </span>
                <h2 className="text-lg font-extrabold text-foreground mt-1.5">
                  Configure Point Rules
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Customize how many points students earn for marks, tasks, high scores, and attendance.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer shrink-0"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 mt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    Points per Mark Awarded
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={pointsPerMark}
                    onChange={(e) => setPointsPerMark(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-foreground outline-hidden focus:border-secondary"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    Points per Graded Task
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pointsPerTask}
                    onChange={(e) => setPointsPerTask(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-foreground outline-hidden focus:border-secondary"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-background border border-border/80 sm:col-span-2">
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    High Score Bonus (80%+ on any exam/quiz)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={highScoreBonus}
                    onChange={(e) => setHighScoreBonus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-foreground outline-hidden focus:border-secondary"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    Points per Present Day
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pointsPerPresent}
                    onChange={(e) => setPointsPerPresent(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-foreground outline-hidden focus:border-secondary"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    Points per Late Day
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={pointsPerLate}
                    onChange={(e) => setPointsPerLate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-xs font-bold text-foreground outline-hidden focus:border-secondary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/70">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full bg-background border border-border text-xs font-bold text-muted hover:text-foreground cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : "Save Rules"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
