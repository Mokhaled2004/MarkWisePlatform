"use client";

import { useCohort } from "@/lib/context/CohortContext";
import { useAuth } from "@/lib/context/AuthContext";

export function CohortStatsBar() {
  const { cohorts, activeCohort } = useCohort();
  const { isStudent } = useAuth();

  const totalClasses = cohorts.length;
  const totalStudents = cohorts.reduce((sum, c) => sum + (c.students_count || 0), 0);
  const totalPending = cohorts.reduce((sum, c) => sum + (c.pending_papers || 0), 0);
  const avgMark =
    cohorts.length > 0
      ? (cohorts.reduce((sum, c) => sum + (c.average_score || 0), 0) / cohorts.length).toFixed(1)
      : "0";

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {/* KPI 1 */}
      <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
        <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
          {activeCohort ? "Selected Class" : isStudent ? "Joined Cohorts" : "Active Cohorts"}
        </span>
        <div className="text-xl sm:text-2xl font-black text-foreground truncate">
          {activeCohort ? activeCohort.name : `${totalClasses} ${totalClasses === 1 ? "Class" : "Classes"}`}
        </div>
        <p className="text-[11px] text-muted mt-0.5 truncate">
          {activeCohort ? activeCohort.subject_code : "Organized by session"}
        </p>
      </div>

      {/* KPI 2 */}
      <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
        <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
          {isStudent ? "Classmates" : "Enrolled Students"}
        </span>
        <div className="text-xl sm:text-2xl font-black text-foreground">
          {(() => {
            const count = activeCohort ? activeCohort.students_count : totalStudents;
            return `${count} ${count === 1 ? "Student" : "Students"}`;
          })()}
        </div>
        <p className="text-[11px] text-muted mt-0.5">
          {activeCohort ? "In this cohort" : "Across all active classes"}
        </p>
      </div>

      {/* KPI 3 */}
      <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
        <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
          Average Score
        </span>
        <div className="text-xl sm:text-2xl font-black text-foreground">
          {activeCohort ? `${activeCohort.average_score}%` : `${avgMark}%`}
        </div>
        <p className="text-[11px] text-muted mt-0.5">
          {(() => {
            const val = activeCohort ? activeCohort.average_score : parseFloat(avgMark);
            if (!val || val <= 0) return "No graded papers yet";
            if (val >= 90) return "Grade A* range";
            if (val >= 80) return "Grade A range";
            if (val >= 70) return "Grade B range";
            if (val >= 60) return "Grade C range";
            if (val >= 50) return "Grade D range";
            if (val >= 40) return "Grade E range";
            return "Below Grade E";
          })()}
        </p>
      </div>

      {/* KPI 4 */}
      <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
        <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
          Pending Evaluations
        </span>
        <div className="text-xl sm:text-2xl font-black text-primary">
          {(() => {
            const count = activeCohort ? activeCohort.pending_papers : totalPending;
            return `${count} ${count === 1 ? "Paper" : "Papers"}`;
          })()}
        </div>
        <p className="text-[11px] text-muted mt-0.5">
          Awaiting teacher sign-off
        </p>
      </div>
    </div>
  );
}
