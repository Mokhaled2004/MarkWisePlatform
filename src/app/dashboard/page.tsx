"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { CohortSwitcher } from "@/components/cohorts/CohortSwitcher";
import { GradingQueueKpiCard } from "@/components/dashboard/GradingQueueKpiCard";
import { StudentsCohortsKpiCard } from "@/components/dashboard/StudentsCohortsKpiCard";
import { MergedHighlightCard } from "@/components/dashboard/MergedHighlightCard";
import { ScoreProgressionCard } from "@/components/dashboard/ScoreProgressionCard";
import { RecentSubmissionsCard } from "@/components/dashboard/RecentSubmissionsCard";
import { ActiveTasksCard } from "@/components/dashboard/ActiveTasksCard";
import { PaperQuotaCard } from "@/components/dashboard/PaperQuotaCard";
import { StudentParentRequestsCard } from "@/components/dashboard/StudentParentRequestsCard";
import { ParentDashboardView } from "@/components/dashboard/ParentDashboardView";

export default function DashboardPage() {
  const { user, isTeacher, isStudent, isParent } = useAuth();
  const { activeCohort } = useCohort();

  const kpiRef = useRef<HTMLDivElement | null>(null);
  const [kpiHeight, setKpiHeight] = useState<number>(176);

  useEffect(() => {
    const el = kpiRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) setKpiHeight(h);
    };

    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (isParent) {
    return <ParentDashboardView />;
  }

  const displayName = user?.full_name || (isTeacher ? "Teacher" : "Student");

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-border/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Welcome back, {displayName}
          </h1>
          <p className="text-xs text-muted mt-1">
            {activeCohort
              ? `Scoped to ${activeCohort.name} (${activeCohort.subject_code})`
              : "Overview across your cohorts, grading queue, and performance trends"}
          </p>
        </div>

        {isTeacher && (
          <div className="flex items-center gap-2.5 shrink-0">
            <CohortSwitcher align="right" />
          </div>
        )}
      </div>

      {/* Pending Parenting Requests for Students */}
      {isStudent && <StudentParentRequestsCard />}

      {/* Unified 12-Column Bento Grid so the L-Shaped Merged Card interlocks cleanly */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Row 1 Left: KPI 1 + KPI 2 */}
        <div ref={kpiRef} className="lg:col-span-3 lg:row-start-1">
          <GradingQueueKpiCard />
        </div>

        <div className="lg:col-span-3 lg:row-start-1">
          <StudentsCohortsKpiCard />
        </div>

        {/* Merged White L-Shaped Card (KPI 3 + KPI 4 + Side Box 1) */}
        <div className="lg:col-start-7 lg:col-span-6 lg:row-start-1 lg:row-span-2">
          <MergedHighlightCard topHeight={kpiHeight} gap={20} radius={24} />
        </div>

        {/* Row 2 Left (sits inside the L-cutout): Score Progression Chart */}
        <div className="relative z-10 lg:col-start-1 lg:col-span-8 lg:row-start-2">
          <ScoreProgressionCard />
        </div>

        {/* Row 3: Recent Submissions Feed + Active Tasks & Paper Quota */}
        <div className="lg:col-span-8">
          <RecentSubmissionsCard />
        </div>

        <div className="lg:col-span-4 lg:h-[400px] flex flex-col gap-5">
          <ActiveTasksCard />
          <PaperQuotaCard />
        </div>
      </div>
    </div>
  );
}
