"use client";

import { useState } from "react";
import { CohortItem, useCohort } from "@/lib/context/CohortContext";
import { useAuth } from "@/lib/context/AuthContext";

interface CohortCardProps {
  cohort: CohortItem;
  onViewRoster: (cohort: CohortItem) => void;
}

export function CohortCard({ cohort, onViewRoster }: CohortCardProps) {
  const { activeCohortId, setActiveCohortId } = useCohort();
  const { isStudent } = useAuth();
  const [copied, setCopied] = useState(false);

  const isActive = activeCohortId === cohort.id;

  const handleCopyCode = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(cohort.class_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleActive = () => {
    if (isActive) {
      setActiveCohortId(null); // Return to All Cohorts
    } else {
      setActiveCohortId(cohort.id); // Activate this cohort
    }
  };

  return (
    <div
      className={`relative rounded-3xl p-6 transition-all border ${
        isActive
          ? "bg-surface border-primary shadow-md shadow-primary/10 ring-1 ring-primary/30"
          : "bg-surface border-border hover:border-border/80 shadow-xs"
      }`}
    >
      {/* Top Row: Subject Tag + Active Badge */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-background border border-border text-foreground">
          {cohort.subject_code}
        </span>

        {isActive ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-primary text-white shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            Active Filter
          </span>
        ) : (
          <span className="text-[10px] font-semibold text-muted">
            {cohort.session_term}
          </span>
        )}
      </div>

      {/* Cohort Title */}
      <h3 className="text-lg font-extrabold text-foreground tracking-tight leading-snug">
        {cohort.name}
      </h3>
      <p className="text-xs text-muted mt-0.5">
        Target: {cohort.session_term}
      </p>

      {/* Class Join Code Pill */}
      <div className="mt-4 p-3 rounded-2xl bg-background border border-border/80 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[10px] font-bold text-muted uppercase tracking-wider block leading-none">
            {isStudent ? "Class Code" : "Student Join Code"}
          </span>
          <span className="text-xs font-mono font-black text-foreground mt-1 block truncate">
            {cohort.class_code}
          </span>
        </div>
        <button
          onClick={handleCopyCode}
          className="px-2.5 py-1.5 rounded-xl bg-surface hover:bg-surface/80 border border-border text-[11px] font-bold text-foreground transition-all shrink-0 cursor-pointer"
          title="Copy invite code to clipboard"
        >
          {copied ? "Copied!" : "Copy Code"}
        </button>
      </div>

      {/* Metrics Row (Teacher Only) */}
      {!isStudent ? (
        <div className="grid grid-cols-3 gap-2 py-4 my-2 border-y border-border/60">
          <div>
            <span className="text-[10px] font-semibold text-muted block">Enrolled</span>
            <span className="text-sm font-extrabold text-foreground">{cohort.students_count}</span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-muted block">Class Avg</span>
            <span className="text-sm font-extrabold text-foreground">
              {cohort.average_score > 0 ? `${cohort.average_score}%` : "—"}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-muted block">Pending</span>
            <span className="text-sm font-extrabold text-primary">
              {cohort.pending_papers} papers
            </span>
          </div>
        </div>
      ) : (
        <div className="my-3" />
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={handleToggleActive}
          className={`flex-1 py-2 px-3 rounded-full text-xs font-bold transition-all cursor-pointer ${
            isActive
              ? "bg-secondary text-white hover:bg-[#1a1020]"
              : "bg-surface hover:bg-background border border-border text-foreground"
          }`}
        >
          {isActive ? "Clear Active Filter" : "Activate Dashboard"}
        </button>

        {!isStudent && (
          <button
            onClick={() => onViewRoster(cohort)}
            className="py-2 px-3.5 rounded-full bg-background hover:bg-surface border border-border text-xs font-bold text-muted hover:text-foreground transition-colors cursor-pointer"
            title="View Student Roster"
          >
            Roster
          </button>
        )}
      </div>
    </div>
  );
}
