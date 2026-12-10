"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { PointRulesModal } from "@/components/leaderboard/PointRulesModal";
import {
  DEFAULT_LEADERBOARD_RULES,
  type LeaderboardEntry,
  type LeaderboardRules,
} from "@/lib/leaderboard-types";

type SortMode = "total" | "exams" | "attendance" | "average";

function StudentAvatar({
  name,
  avatarUrl,
  sizeClass,
  ringClass,
  fallbackBgClass,
}: {
  name: string;
  avatarUrl?: string | null;
  sizeClass: string;
  ringClass: string;
  fallbackBgClass: string;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "S";
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} rounded-full object-cover shrink-0 ${ringClass}`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-full flex items-center justify-center font-black shrink-0 ${ringClass} ${fallbackBgClass}`}
    >
      {initial}
    </div>
  );
}

export default function LeaderboardPage() {
  const { user, isTeacher, role } = useAuth();
  const { activeCohort, activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [rules, setRules] = useState<LeaderboardRules>(DEFAULT_LEADERBOARD_RULES);
  const [sortMode, setSortMode] = useState<SortMode>("total");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  const fetchLeaderboard = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/leaderboard?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setEntries(Array.isArray(data.leaderboard) ? data.leaderboard : []);
        if (data.rules) setRules(data.rules);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  const sortedEntries = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      if (sortMode === "exams") return b.exam_points - a.exam_points || b.total_points - a.total_points;
      if (sortMode === "attendance") return b.attendance_points - a.attendance_points || b.total_points - a.total_points;
      if (sortMode === "average") return b.average_pct - a.average_pct || b.total_points - a.total_points;
      return b.total_points - a.total_points || b.average_pct - a.average_pct;
    });
    return copy;
  }, [entries, sortMode]);

  const topThree = sortedEntries.slice(0, 3);
  const restEntries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = sortedEntries.map((item, idx) => ({ ...item, rank: idx + 1 }));
    if (!q) return list.slice(3);
    return list.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        (s.candidate_number || "").toLowerCase().includes(q)
    );
  }, [sortedEntries, searchQuery]);

  const podiumOrder = useMemo(() => {
    if (topThree.length === 0) return [];
    if (topThree.length === 1) return [{ entry: topThree[0], rank: 1 }];
    if (topThree.length === 2) {
      return [
        { entry: topThree[1], rank: 2 },
        { entry: topThree[0], rank: 1 },
      ];
    }
    return [
      { entry: topThree[1], rank: 2 },
      { entry: topThree[0], rank: 1 },
      { entry: topThree[2], rank: 3 },
    ];
  }, [topThree]);

  const getScoreDisplay = (item: LeaderboardEntry) => {
    if (sortMode === "exams") return `${item.exam_points} pts`;
    if (sortMode === "attendance") return `${item.attendance_points} pts`;
    if (sortMode === "average") return `${item.average_pct}%`;
    return `${item.total_points} pts`;
  };

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Session Standings
            </span>
            {activeCohort && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {activeCohort.name}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Student Leaderboard
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Cumulative points earned across all exams, quizzes, classified tasks, past papers, and daily attendance since the start of the session.
          </p>
        </div>

        {/* Points Rules Pill + Configure Button */}
        <div className="flex items-center gap-2.5 flex-wrap w-full lg:w-auto lg:shrink-0">
          <div className="min-h-[40px] py-2 sm:py-0 sm:h-10 px-4 rounded-2xl sm:rounded-full bg-surface border border-border text-[11px] text-muted flex flex-wrap items-center gap-x-2.5 gap-y-1 max-w-full">
            <span className="font-extrabold text-foreground">Rules:</span>
            <span>{rules.points_per_mark}p/mark</span>
            <span>·</span>
            <span>+{rules.points_per_task}p/task</span>
            <span>·</span>
            <span>+{rules.high_score_bonus}p (80%+)</span>
            <span>·</span>
            <span>+{rules.points_per_present}p/present</span>
            <span>·</span>
            <span>+{rules.points_per_late}p/late</span>
          </div>

          {!isStudent && (
            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              className="h-10 px-4 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              Point Rules
            </button>
          )}
        </div>
      </div>

      {/* Sort Pills + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex sm:h-10 items-center gap-1 sm:gap-0 p-1.5 sm:p-1 rounded-2xl sm:rounded-full bg-surface border border-border shadow-2xs self-start w-full sm:w-auto">
          {(
            [
              { id: "total", label: "Overall Points" },
              { id: "exams", label: "Exams & Tasks" },
              { id: "attendance", label: "Attendance" },
              { id: "average", label: "Average %" },
            ] as const
          ).map((tab) => {
            const active = sortMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSortMode(tab.id)}
                className={`h-8 px-3 sm:px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center whitespace-nowrap ${
                  active
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            placeholder="Search student or #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden shadow-2xs"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Calculating session standings..." />
        </div>
      ) : sortedEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-surface rounded-3xl border border-dashed border-border/80">
          <h3 className="text-base font-extrabold text-foreground">No Students Ranked Yet</h3>
          <p className="text-xs text-muted max-w-md mt-1">
            Add students to your cohort, take attendance, or grade submissions to populate the leaderboard.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top 3 Podium */}
          {!searchQuery.trim() && podiumOrder.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end pt-2">
              {podiumOrder.map(({ entry, rank }) => {
                const isFirst = rank === 1;
                const isSecond = rank === 2;
                const badgeCls = isFirst
                  ? "bg-primary text-white shadow-md shadow-primary/30"
                  : isSecond
                  ? "bg-secondary text-white"
                  : "bg-[#ecfdf5] text-success border border-[#a7f3d0]";

                const cardBorder = isFirst
                  ? "border-primary/50 shadow-md shadow-primary/10 md:-translate-y-3"
                  : "border-border/90 shadow-xs";

                const avatarBg = isFirst
                  ? "bg-primary-light text-primary"
                  : isSecond
                  ? "bg-secondary-light text-secondary"
                  : "bg-[#ecfdf5] text-success";

                const avatarRing = isFirst
                  ? "border-2 border-primary ring-4 ring-primary/15"
                  : "border border-border";

                return (
                  <motion.div
                    key={entry.student_key}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: rank * 0.05 }}
                    className={`relative rounded-3xl bg-surface border p-6 flex flex-col items-center text-center transition-all ${cardBorder}`}
                  >
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold mb-4 ${badgeCls}`}
                    >
                      {isFirst ? "#1 Leader" : isSecond ? "#2 Runner-up" : "#3 Third Place"}
                    </span>

                    <div className="mb-3">
                      <StudentAvatar
                        name={entry.student_name}
                        avatarUrl={entry.avatar_url}
                        sizeClass="w-16 h-16 text-xl"
                        ringClass={avatarRing}
                        fallbackBgClass={avatarBg}
                      />
                    </div>

                    <h2 className="text-base font-extrabold text-foreground truncate max-w-full">
                      {entry.student_name}
                    </h2>
                    <p className="text-[11px] text-muted mt-0.5">
                      {entry.candidate_number
                        ? `#${entry.candidate_number}`
                        : entry.cohort_name || "Cohort Student"}
                    </p>

                    <div className="mt-4 mb-4">
                      <span
                        className={`text-3xl font-black tracking-tight tabular-nums ${
                          isFirst ? "text-primary" : "text-foreground"
                        }`}
                      >
                        {getScoreDisplay(entry)}
                      </span>
                    </div>

                    <div className="w-full pt-3 border-t border-border/60 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-muted block text-[10px]">Exams</span>
                        <span className="font-extrabold text-foreground">{entry.exam_points}p</span>
                      </div>
                      <div>
                        <span className="text-muted block text-[10px]">Attend.</span>
                        <span className="font-extrabold text-foreground">{entry.attendance_points}p</span>
                      </div>
                      <div>
                        <span className="text-muted block text-[10px]">Avg</span>
                        <span className="font-extrabold text-success">{entry.average_pct}%</span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Ordered Standings Table (Ranks 4+ or all search matches) */}
          {restEntries.length > 0 && (
            <div className="bg-surface rounded-3xl border border-border/90 divide-y divide-border/60 overflow-hidden shadow-xs">
              {restEntries.map((stu) => {
                const isMe =
                  user?.full_name &&
                  stu.student_name.trim().toLowerCase() === user.full_name.trim().toLowerCase();

                return (
                  <div
                    key={stu.student_key}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 transition-colors ${
                      isMe ? "bg-primary-light/50" : "hover:bg-background/60"
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-background border border-border text-xs font-black text-foreground flex items-center justify-center shrink-0 tabular-nums">
                        #{stu.rank}
                      </span>

                      <StudentAvatar
                        name={stu.student_name}
                        avatarUrl={stu.avatar_url}
                        sizeClass="w-9 h-9 text-xs"
                        ringClass="border border-secondary/15"
                        fallbackBgClass="bg-secondary-light text-secondary"
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-foreground truncate">
                            {stu.student_name}
                          </span>
                          {isMe && (
                            <span className="px-2 py-0.2 rounded-full bg-primary text-white text-[9px] font-extrabold">
                              You
                            </span>
                          )}
                          {stu.candidate_number && (
                            <span className="text-[11px] font-mono text-muted">
                              #{stu.candidate_number}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-muted">
                          {stu.graded_tasks} graded {stu.graded_tasks === 1 ? "task" : "tasks"} ·{" "}
                          {stu.present_count} present
                          {stu.late_count > 0 ? ` · ${stu.late_count} late` : ""}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0 self-end sm:self-auto">
                      <div className="text-right text-[11px]">
                        <span className="text-muted block">Avg Score</span>
                        <span className="font-extrabold text-success">{stu.average_pct}%</span>
                      </div>
                      <div className="text-right min-w-[78px]">
                        <span className="text-[10px] text-muted uppercase font-bold block">
                          {sortMode === "average" ? "Score" : "Points"}
                        </span>
                        <span className="text-base font-black text-foreground tabular-nums">
                          {getScoreDisplay(stu)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Point Rules Modal */}
      <PointRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        rules={rules}
        onSaved={fetchLeaderboard}
      />
    </div>
  );
}
