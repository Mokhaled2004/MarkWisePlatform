"use client";

import { useState } from "react";
import { useCohort, CohortItem } from "@/lib/context/CohortContext";
import { useAuth } from "@/lib/context/AuthContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CohortStatsBar } from "@/components/cohorts/CohortStatsBar";
import { CohortCard } from "@/components/cohorts/CohortCard";
import { CreateCohortModal } from "@/components/cohorts/CreateCohortModal";
import { CohortRosterModal } from "@/components/cohorts/CohortRosterModal";
import { CohortSwitcher } from "@/components/cohorts/CohortSwitcher";
import { CatLoader } from "@/components/ui/CatLoader";

export default function CohortsPage() {
  const { cohorts, joinCohort, isLoading } = useCohort();
  const { isStudent } = useAuth();
  const { toast } = useToast();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [rosterModalCohort, setRosterModalCohort] = useState<CohortItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = joinCode.trim();
    if (!trimmed) {
      toast.error("Missing Code", "Please enter the cohort join code from your teacher.");
      return;
    }
    setIsJoining(true);
    try {
      const res = await joinCohort(trimmed);
      setJoinCode("");
      if (res.already_joined) {
        toast.info(
          "Already Enrolled",
          `You are already in "${res.cohort.name}". It is now active on your dashboard.`
        );
      } else {
        toast.success(
          "Joined Cohort",
          `Enrolled in "${res.cohort.name}"! Your dashboard is now filtered to this class.`
        );
      }
    } catch (err: unknown) {
      toast.error(
        "Join Failed",
        err instanceof Error ? err.message : "Could not join cohort."
      );
    } finally {
      setIsJoining(false);
    }
  };

  const filteredCohorts = cohorts.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.subject_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.class_code.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      
      {/* Top Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isStudent ? "My Cohorts & Classes" : "Cohorts & Classes"}
          </h1>
          <p className="text-sm text-muted mt-1">
            {isStudent
              ? "Enter your teacher's join code to enroll in a class, and select a cohort to filter your dashboard."
              : "Create class groups, distribute invite codes, and activate a class to filter your dashboard."}
          </p>
        </div>

        {/* Action Controls & Scope Switcher */}
        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          <div className="[&_button]:h-10 [&_button]:py-0">
            <CohortSwitcher
              onOpenCreateModal={isStudent ? undefined : () => setCreateModalOpen(true)}
              align="right"
            />
          </div>
          {!isStudent && cohorts.length > 0 && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="h-10 px-5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <span className="text-primary font-black text-sm">+</span>
              <span>Create New Cohort</span>
            </button>
          )}
        </div>
      </div>

      {/* Student Join Cohort Card */}
      {isStudent && (
        <div className="rounded-3xl bg-surface border border-border p-5 sm:p-6 shadow-xs">
          <form onSubmit={handleJoinSubmit} className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <h2 className="text-sm font-extrabold text-foreground">Join a Class with Code</h2>
              </div>
              <p className="text-xs text-muted">
                Paste the invite code shared by your teacher (e.g., <span className="font-mono font-bold text-foreground">JUN26-0580-4F2A</span>).
              </p>
            </div>

            <div className="flex items-center gap-2.5 w-full md:w-auto">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter cohort code..."
                className="flex-1 md:w-56 h-10 px-4 rounded-full bg-background border border-border text-xs font-mono font-bold text-foreground placeholder:text-muted/60 placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-secondary transition-all"
              />
              <button
                type="submit"
                disabled={isJoining}
                className="h-10 px-5 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-60 text-white text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer shrink-0"
              >
                {isJoining ? "Joining..." : "Join Cohort"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KPI Stats Strip (Teacher Only) */}
      {!isStudent && <CohortStatsBar />}

      {/* Search Bar + Controls */}
      {cohorts.length > 0 && (
        <div className="flex items-center justify-between gap-4 pt-2">
          <div className="relative max-w-sm w-full">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search classes or codes..."
              className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-foreground text-xs placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
            />
          </div>

          <span className="text-xs font-bold text-muted hidden sm:inline">
            {filteredCohorts.length} {filteredCohorts.length === 1 ? "Class" : "Classes"} Available
          </span>
        </div>
      )}

      {/* Cohorts Grid or Clean Empty State (NO HARDCODED DATA) */}
      {isLoading && cohorts.length === 0 ? (
        <div className="rounded-3xl bg-surface border border-border p-12 flex flex-col items-center justify-center text-center shadow-xs min-h-[300px]">
          <CatLoader
            size={120}
            message="Loading Cohorts..."
            submessage="Retrieving your class rosters from Neon PostgreSQL"
          />
        </div>
      ) : cohorts.length === 0 ? (
        <div className="rounded-3xl bg-surface border border-border p-12 flex flex-col items-center justify-center text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-background border border-border flex items-center justify-center text-muted mb-4">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          </div>
          <h3 className="text-base font-extrabold text-foreground">
            {isStudent ? "You haven't joined any cohorts yet" : "No class cohorts created yet"}
          </h3>
          <p className="text-xs text-muted max-w-sm mt-1 mb-5 leading-relaxed">
            {isStudent
              ? "Ask your teacher for a cohort join code and enter it above to unlock your class exams, sessions, announcements, and leaderboard."
              : "Create your first class cohort to generate student invite codes, track class-wide grades, and receive submissions."}
          </p>
          {!isStudent && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="px-6 py-3 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer flex items-center gap-2"
            >
              <span className="text-primary font-black text-sm">+</span>
              <span>Create Your First Cohort</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCohorts.map((cohort) => (
            <CohortCard
              key={cohort.id}
              cohort={cohort}
              onViewRoster={(c) => setRosterModalCohort(c)}
            />
          ))}

          {/* Add Another Class Card (Teacher Only) */}
          {!isStudent && (
            <div
              onClick={() => setCreateModalOpen(true)}
              className="rounded-3xl border-2 border-dashed border-border hover:border-secondary/40 p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:bg-surface/50 group min-h-[260px]"
            >
              <div className="w-12 h-12 rounded-2xl bg-surface group-hover:bg-secondary/10 flex items-center justify-center text-muted group-hover:text-secondary transition-colors mb-3">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </div>
              <h4 className="text-sm font-extrabold text-foreground group-hover:text-primary transition-colors">
                Add Another Class
              </h4>
              <p className="text-xs text-muted max-w-[200px] mt-1">
                Create a new cohort for a different subject, group, or year.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Modals (Teacher Only) */}
      {!isStudent && (
        <>
          <CreateCohortModal
            isOpen={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
          />

          <CohortRosterModal
            cohort={rosterModalCohort}
            onClose={() => setRosterModalCohort(null)}
          />
        </>
      )}

    </div>
  );
}
