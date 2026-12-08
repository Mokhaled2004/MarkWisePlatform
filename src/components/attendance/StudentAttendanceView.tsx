"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";

interface StudentAttendanceRecord {
  id: string;
  cohort_id: string | null;
  cohort_name: string | null;
  subject_code: string | null;
  attendance_date: string;
  status: "PRESENT" | "LATE" | "ABSENT" | string;
  updated_at: string;
}

interface AttendanceSummary {
  total_sessions: number;
  present_count: number;
  late_count: number;
  absent_count: number;
  attendance_rate: number;
  punctuality_rate: number;
  current_streak: number;
  longest_streak: number;
}

interface MonthlyBreakdown {
  month: string;
  total: number;
  present: number;
  late: number;
  absent: number;
}

function formatMonthLabel(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function formatDateLabel(dateStr: string): { main: string; weekday: string } {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { main: dateStr, weekday: "" };
  return {
    main: d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
    weekday: d.toLocaleDateString(undefined, { weekday: "long" }),
  };
}

export function StudentAttendanceView({ isParent = false }: { isParent?: boolean }) {
  const { activeCohort, activeCohortId } = useCohort();
  const [records, setRecords] = useState<StudentAttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary>({
    total_sessions: 0,
    present_count: 0,
    late_count: 0,
    absent_count: 0,
    attendance_rate: 0,
    punctuality_rate: 0,
    current_streak: 0,
    longest_streak: 0,
  });
  const [monthly, setMonthly] = useState<MonthlyBreakdown[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PRESENT" | "LATE" | "ABSENT">("ALL");
  const [isLoading, setIsLoading] = useState(true);

  const fetchMyAttendance = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/attendance?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setRecords(Array.isArray(data.records) ? data.records : []);
        if (data.summary) setSummary(data.summary);
        setMonthly(Array.isArray(data.monthly_breakdown) ? data.monthly_breakdown : []);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchMyAttendance();
  }, [fetchMyAttendance]);

  const filteredRecords = useMemo(() => {
    if (statusFilter === "ALL") return records;
    return records.filter((r) => (r.status || "").toUpperCase() === statusFilter);
  }, [records, statusFilter]);

  const presentPct =
    summary.total_sessions > 0
      ? Math.round((summary.present_count / summary.total_sessions) * 100)
      : 0;
  const latePct =
    summary.total_sessions > 0
      ? Math.round((summary.late_count / summary.total_sessions) * 100)
      : 0;
  const absentPct = Math.max(0, 100 - presentPct - latePct);

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-success" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-success">
              Attendance Analytics
            </span>
            {activeCohort && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {activeCohort.name}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isParent ? "Child's Attendance & Tracking" : "My Attendance & Tracking"}
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            {isParent
              ? "Track your child's class attendance rate, punctuality, attendance streaks, and session-by-session history."
              : "Track your class attendance rate, punctuality, attendance streaks, and session-by-session history."}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Analyzing your attendance records..." />
        </div>
      ) : records.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <div className="w-14 h-14 rounded-2xl bg-success/10 text-success flex items-center justify-center mb-3">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-base font-extrabold text-foreground">No Attendance Recorded Yet</h3>
          <p className="text-xs text-muted max-w-sm mt-1 leading-relaxed">
            {activeCohort
              ? `No attendance sessions have been logged for ${activeCohort.name} yet.`
              : "Once your teacher takes attendance in class, your analytics and tracking history will appear here."}
          </p>
        </div>
      ) : (
        <>
          {/* KPI Analytics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
                Attendance Rate
              </span>
              <div className="text-2xl sm:text-3xl font-black text-foreground">
                {summary.attendance_rate}%
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-background overflow-hidden border border-border/60">
                <div
                  className={`h-full rounded-full transition-all ${
                    summary.attendance_rate >= 85
                      ? "bg-emerald-500"
                      : summary.attendance_rate >= 70
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                  style={{ width: `${summary.attendance_rate}%` }}
                />
              </div>
              <p className="text-[11px] text-muted mt-1.5">
                {summary.present_count + summary.late_count} of {summary.total_sessions} sessions attended
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
                On-Time Punctuality
              </span>
              <div className="text-2xl sm:text-3xl font-black text-emerald-600">
                {summary.punctuality_rate}%
              </div>
              <p className="text-[11px] text-muted mt-2">
                <strong className="text-foreground">{summary.present_count}</strong> Present on time
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
                Late &amp; Absences
              </span>
              <div className="flex items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-black text-amber-600">
                  {summary.late_count}
                  <span className="text-xs font-bold ml-1">Late</span>
                </span>
                <span className="text-2xl sm:text-3xl font-black text-rose-600">
                  {summary.absent_count}
                  <span className="text-xs font-bold ml-1">Absent</span>
                </span>
              </div>
              <p className="text-[11px] text-muted mt-2">
                Across {summary.total_sessions} recorded classes
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
                Attendance Streak
              </span>
              <div className="text-2xl sm:text-3xl font-black text-primary">
                {summary.current_streak}
                <span className="text-xs font-bold text-muted ml-1.5">
                  {summary.current_streak === 1 ? "session" : "sessions"}
                </span>
              </div>
              <p className="text-[11px] text-muted mt-2">
                Best streak: <strong className="text-foreground">{summary.longest_streak}</strong>
              </p>
            </div>
          </div>

          {/* Visual Distribution + Monthly Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Status Breakdown Bar */}
            <div className="p-6 rounded-3xl bg-surface border border-border shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-foreground">Status Breakdown</h2>
                  <p className="text-xs text-muted">Proportion of Present, Late, and Absent sessions</p>
                </div>
                <span className="text-xs font-mono font-bold text-muted">
                  {summary.total_sessions} Total
                </span>
              </div>

              <div className="h-4 w-full rounded-full bg-background overflow-hidden flex border border-border/60">
                {presentPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${presentPct}%` }}
                    title={`Present: ${presentPct}%`}
                  />
                )}
                {latePct > 0 && (
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${latePct}%` }}
                    title={`Late: ${latePct}%`}
                  />
                )}
                {absentPct > 0 && summary.absent_count > 0 && (
                  <div
                    className="h-full bg-rose-500 transition-all"
                    style={{ width: `${absentPct}%` }}
                    title={`Absent: ${absentPct}%`}
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-[10px] font-extrabold uppercase text-emerald-700 block">
                    Present
                  </span>
                  <span className="text-lg font-black text-emerald-700">
                    {summary.present_count}
                  </span>
                  <span className="text-[10px] text-emerald-700/80 ml-1">({presentPct}%)</span>
                </div>
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                  <span className="text-[10px] font-extrabold uppercase text-amber-700 block">
                    Late
                  </span>
                  <span className="text-lg font-black text-amber-700">
                    {summary.late_count}
                  </span>
                  <span className="text-[10px] text-amber-700/80 ml-1">({latePct}%)</span>
                </div>
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20">
                  <span className="text-[10px] font-extrabold uppercase text-rose-700 block">
                    Absent
                  </span>
                  <span className="text-lg font-black text-rose-700">
                    {summary.absent_count}
                  </span>
                  <span className="text-[10px] text-rose-700/80 ml-1">
                    ({summary.absent_count > 0 ? absentPct : 0}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Monthly Trend */}
            <div className="p-6 rounded-3xl bg-surface border border-border shadow-xs space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-foreground">Monthly Attendance Trend</h2>
                <p className="text-xs text-muted">Attendance rate grouped by month</p>
              </div>

              <div className="space-y-3 max-h-44 overflow-y-auto pr-1">
                {monthly.map((m) => {
                  const pct = m.total > 0 ? Math.round(((m.present + m.late) / m.total) * 100) : 0;
                  return (
                    <div key={m.month} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">
                          {formatMonthLabel(m.month)}
                        </span>
                        <span className="font-mono text-[11px] text-muted">
                          <strong className="text-foreground">{pct}%</strong> &middot; {m.present}P /{" "}
                          {m.late}L / {m.absent}A
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-background overflow-hidden border border-border/60">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 85
                              ? "bg-emerald-500"
                              : pct >= 70
                              ? "bg-amber-500"
                              : "bg-rose-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Session-by-Session History Log */}
          <div className="bg-surface rounded-3xl border border-border/80 overflow-hidden shadow-2xs">
            <div className="p-5 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-foreground">
                  Session History ({filteredRecords.length})
                </h2>
                <p className="text-xs text-muted">Detailed date-by-date attendance log</p>
              </div>

              <div className="inline-flex items-center p-1 rounded-full bg-background border border-border self-start">
                {(["ALL", "PRESENT", "LATE", "ABSENT"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                      statusFilter === tab
                        ? "bg-secondary text-white shadow-2xs"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {tab === "ALL"
                      ? `All (${records.length})`
                      : tab === "PRESENT"
                      ? `Present (${summary.present_count})`
                      : tab === "LATE"
                      ? `Late (${summary.late_count})`
                      : `Absent (${summary.absent_count})`}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-border/60">
              {filteredRecords.map((rec) => {
                const st = (rec.status || "").toUpperCase();
                const { main, weekday } = formatDateLabel(rec.attendance_date);
                return (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-hover/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          st === "PRESENT"
                            ? "bg-emerald-500"
                            : st === "LATE"
                            ? "bg-amber-500"
                            : "bg-rose-500"
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-foreground truncate">
                          {main}{" "}
                          {weekday && (
                            <span className="font-normal text-muted">({weekday})</span>
                          )}
                        </p>
                        {rec.cohort_name && (
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                            {rec.cohort_name}
                            {rec.subject_code ? ` · ${rec.subject_code}` : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 border ${
                        st === "PRESENT"
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/25"
                          : st === "LATE"
                          ? "bg-amber-500/10 text-amber-700 border-amber-500/25"
                          : "bg-rose-500/10 text-rose-700 border-rose-500/25"
                      }`}
                    >
                      {st}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
