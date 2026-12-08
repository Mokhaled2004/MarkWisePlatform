"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { EChartsOption } from "echarts";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import type { MistakeTimelinePoint, TrackedMistake } from "@/lib/mistakeCategorizer";
import {
  Highlight,
  KIND_LABEL,
  SortBy,
  StatusFilter,
  Suggestion,
  TYPE_LABELS,
  TYPE_ORDER,
  TaskItem,
  truncate,
} from "@/components/mistakes/types";
import {
  buildCategoryBarOption,
  buildDonutOption,
  buildHeatmapOption,
  buildProgressionOption,
  buildQuestionOption,
  buildStudentOption,
  buildUnitOption,
} from "@/components/mistakes/mistakeChartOptions";
import { MistakeChartsGrid } from "@/components/mistakes/MistakeChartsGrid";
import { MistakeCard } from "@/components/mistakes/MistakeCard";
import { MistakeActionModal } from "@/components/mistakes/MistakeActionModal";
import { ParentMistakeSummaryView } from "@/components/mistakes/ParentMistakeSummaryView";

export default function MistakeBankPage() {
  const { isTeacher, role } = useAuth();
  const { activeCohortId, activeCohort } = useCohort();
  const isStudent = !isTeacher && role === "student";
  const isParent = !isTeacher && role === "parent";

  const [mistakes, setMistakes] = useState<TrackedMistake[]>([]);
  const [timeline, setTimeline] = useState<MistakeTimelinePoint[]>([]);
  const [createdTasks, setCreatedTasks] = useState<TaskItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [studentFilter, setStudentFilter] = useState("ALL");
  const [unitFilter, setUnitFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [typeFilters, setTypeFilters] = useState<string[]>([]);
  const [assignmentIds, setAssignmentIds] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortBy>("recent");
  const [searchQuery, setSearchQuery] = useState("");

  // UI state
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(true);
  const [visibleCount, setVisibleCount] = useState(10);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [conqueredIds, setConqueredIds] = useState<Set<string>>(new Set());
  const [activePlanMistake, setActivePlanMistake] = useState<TrackedMistake | null>(null);

  const searchRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);

  // Close popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchFocused(false);
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setFilterOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/mistakes?${params.toString()}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load mistake bank");
      const loadedMistakes: TrackedMistake[] = data.mistakes || [];
      setMistakes(loadedMistakes);
      setConqueredIds(
        new Set(
          loadedMistakes
            .filter((m) => m.status === "CONQUERED" && m.progressNote === "Marked as conquered")
            .map((m) => m.id)
        )
      );
      setTimeline(data.timeline || []);
      setExpandedIds(new Set());

      // All created tasks (for the filter dropdown) — best effort
      try {
        const tRes = await fetch(`/api/assignments?${params.toString()}`, { headers });
        if (tRes.ok) {
          const tData = await tRes.json();
          const list: TaskItem[] = (tData.assignments || []).map(
            (a: { id: string; title: string; type?: string | null }) => ({
              id: a.id,
              title: a.title,
              type: (a.type || "classified").toLowerCase(),
              count: 0,
            })
          );
          setCreatedTasks(list);
        }
      } catch {
        // ignore
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error loading mistakes");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const enriched = useMemo(
    () => mistakes.map((m) => (conqueredIds.has(m.id) ? { ...m, status: "CONQUERED" as const } : m)),
    [mistakes, conqueredIds]
  );

  // ---------- Derived option lists ----------
  const studentNames = useMemo(
    () => Array.from(new Set(enriched.map((m) => m.studentName))).sort(),
    [enriched]
  );
  const unitNames = useMemo(
    () => Array.from(new Set(enriched.map((m) => m.unitTitle))).sort(),
    [enriched]
  );
  const categoryList = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const m of enriched) {
      const e = map.get(m.category) || { key: m.category, label: m.categoryLabel, count: 0 };
      e.count += 1;
      map.set(m.category, e);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [enriched]);

  const tasksList: TaskItem[] = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const t of createdTasks) map.set(t.id, { ...t, count: 0 });
    for (const m of enriched) {
      if (!m.assignmentId) continue;
      const e =
        map.get(m.assignmentId) ||
        ({
          id: m.assignmentId,
          title: m.assignmentTitle || m.paperTitle,
          type: m.assignmentType,
          count: 0,
        } as TaskItem);
      e.count += 1;
      map.set(m.assignmentId, e);
    }
    return Array.from(map.values());
  }, [createdTasks, enriched]);

  const studentOptions: DropdownOption[] = useMemo(
    () => [
      { value: "ALL", label: `All Students (${studentNames.length})` },
      ...studentNames.map((n) => ({ value: n, label: n })),
    ],
    [studentNames]
  );
  const unitOptions: DropdownOption[] = useMemo(
    () => [
      { value: "ALL", label: `All Syllabus Units (${unitNames.length})` },
      ...unitNames.map((u) => ({ value: u, label: u })),
    ],
    [unitNames]
  );
  const taskOptions: DropdownOption[] = useMemo(
    () => [
      { value: "ALL", label: `All Exams & Papers (${tasksList.length})` },
      ...tasksList.map((t) => ({
        value: t.id,
        label: `${t.title} (${TYPE_LABELS[t.type] || t.type})`,
      })),
    ],
    [tasksList]
  );
  const selectedTaskDropdownValue =
    assignmentIds.size === 1 ? Array.from(assignmentIds)[0] : "ALL";

  // ---------- Filtering ----------
  const q = searchQuery.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = enriched.filter((m) => {
      if (studentFilter !== "ALL" && m.studentName !== studentFilter) return false;
      if (unitFilter !== "ALL" && m.unitTitle !== unitFilter) return false;
      if (categoryFilter !== "ALL" && m.category !== categoryFilter) return false;
      if (typeFilters.length > 0 && !typeFilters.includes(m.assignmentType)) return false;
      if (assignmentIds.size > 0 && !(m.assignmentId && assignmentIds.has(m.assignmentId))) return false;
      if (statusFilter !== "ALL" && m.status !== statusFilter) return false;
      if (q) {
        const hay = `${m.categoryLabel} ${m.paperTitle} ${m.examinerReason} ${m.studentName} ${m.unitTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "recent") sorted.sort((a, b) => b.timestamp - a.timestamp);
    else if (sortBy === "lost") sorted.sort((a, b) => b.marksLost - a.marksLost);
    else
      sorted.sort((a, b) => {
        const ra = a.status === "REPEATED" ? 1 : 0;
        const rb = b.status === "REPEATED" ? 1 : 0;
        return rb - ra || b.marksLost - a.marksLost;
      });
    return sorted;
  }, [enriched, studentFilter, unitFilter, categoryFilter, typeFilters, assignmentIds, statusFilter, q, sortBy]);

  const filteredTimeline = useMemo(
    () =>
      timeline.filter((t) => {
        if (studentFilter !== "ALL" && t.studentName !== studentFilter) return false;
        if (typeFilters.length > 0 && !typeFilters.includes(t.assignmentType)) return false;
        if (assignmentIds.size > 0 && !(t.assignmentId && assignmentIds.has(t.assignmentId))) return false;
        return true;
      }),
    [timeline, studentFilter, typeFilters, assignmentIds]
  );

  const activeFilterCount =
    (studentFilter !== "ALL" ? 1 : 0) +
    (unitFilter !== "ALL" ? 1 : 0) +
    (categoryFilter !== "ALL" ? 1 : 0) +
    typeFilters.length +
    assignmentIds.size +
    (statusFilter !== "ALL" ? 1 : 0);

  const clearAllFilters = () => {
    setStudentFilter("ALL");
    setUnitFilter("ALL");
    setCategoryFilter("ALL");
    setTypeFilters([]);
    setAssignmentIds(new Set());
    setStatusFilter("ALL");
    setSearchQuery("");
  };

  // ---------- Autocomplete ----------
  const suggestions: Suggestion[] = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    const all: Suggestion[] = [
      ...(!isStudent
        ? studentNames.map((n) => ({ kind: "student" as const, label: n, value: n }))
        : []),
      ...categoryList.map((c) => ({
        kind: "category" as const,
        label: c.label,
        sub: `${c.count} mistake${c.count === 1 ? "" : "s"}`,
        value: c.key,
      })),
      ...unitNames.map((u) => ({ kind: "unit" as const, label: u, value: u })),
      ...tasksList.map((t) => ({
        kind: "task" as const,
        label: t.title,
        sub: TYPE_LABELS[t.type] || t.type,
        value: t.id,
      })),
    ];

    if (!needle) {
      return [
        ...all.filter((s) => s.kind === "category").slice(0, 3),
        ...all.filter((s) => s.kind === "task").slice(0, 3),
        ...all.filter((s) => s.kind === "student").slice(0, 2),
      ];
    }

    const matched = all
      .filter((s) => s.label.toLowerCase().includes(needle))
      .sort((a, b) => {
        const sa = a.label.toLowerCase().startsWith(needle) ? 0 : 1;
        const sb = b.label.toLowerCase().startsWith(needle) ? 0 : 1;
        return sa - sb;
      })
      .slice(0, 7);

    return [
      ...matched,
      { kind: "text", label: `Search “${searchQuery.trim()}” in all mistakes`, value: searchQuery.trim() },
    ];
  }, [searchQuery, studentNames, categoryList, unitNames, tasksList, isStudent]);

  const applySuggestion = (s: Suggestion) => {
    if (s.kind === "student") setStudentFilter(s.value);
    else if (s.kind === "category") setCategoryFilter(s.value);
    else if (s.kind === "unit") setUnitFilter(s.value);
    else if (s.kind === "task") setAssignmentIds((prev) => new Set(prev).add(s.value));
    if (s.kind !== "text") setSearchQuery("");
    setSearchFocused(false);
    setVisibleCount(10);
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const s = suggestions[highlightIdx];
      if (s) applySuggestion(s);
    } else if (e.key === "Escape") {
      setSearchFocused(false);
    }
  };

  // ---------- Stats ----------
  const totalCount = filtered.length;
  const repeatedCount = filtered.filter((m) => m.status === "REPEATED").length;
  const conqueredCount = filtered.filter((m) => m.status === "CONQUERED").length;
  const monitoredCount = totalCount - repeatedCount - conqueredCount;
  const totalLost = filtered.reduce((s, m) => s + m.marksLost, 0);

  const categoryStats = useMemo(() => {
    const map = new Map<string, { label: string; lost: number; count: number; repeated: number }>();
    for (const m of filtered) {
      const e = map.get(m.category) || { label: m.categoryLabel, lost: 0, count: 0, repeated: 0 };
      e.lost += m.marksLost;
      e.count += 1;
      if (m.status === "REPEATED") e.repeated += 1;
      map.set(m.category, e);
    }
    return Array.from(map.values()).sort((a, b) => b.lost - a.lost);
  }, [filtered]);

  const topInsight = useMemo(() => {
    if (categoryStats.length === 0 || totalLost === 0) return null;
    const top = categoryStats[0];
    const pct = Math.round((top.lost / totalLost) * 100);
    return { label: top.label, pct, lost: top.lost };
  }, [categoryStats, totalLost]);

  // Student spotlight
  const spotlightName = isStudent ? null : studentFilter !== "ALL" ? studentFilter : null;
  const spotlight = useMemo(() => {
    if (!spotlightName) return null;
    const tl = timeline
      .filter((t) => t.studentName === spotlightName)
      .sort((a, b) => a.timestamp - b.timestamp);
    const first = tl[0]?.marksLost ?? 0;
    const last = tl[tl.length - 1]?.marksLost ?? 0;
    return {
      name: spotlightName,
      tasks: tl.length,
      first,
      last,
      delta: last - first,
      improving: tl.length >= 2 ? last <= first : null,
      topCategory: categoryStats[0]?.label || "—",
    };
  }, [spotlightName, timeline, categoryStats]);

  // ---------- ECharts options ----------
  const progressionOption: EChartsOption = useMemo(
    () => buildProgressionOption(filteredTimeline, !isStudent && studentFilter === "ALL"),
    [filteredTimeline, studentFilter, isStudent]
  );

  const donutOption: EChartsOption = useMemo(
    () => buildDonutOption(repeatedCount, monitoredCount, conqueredCount, totalCount),
    [repeatedCount, monitoredCount, conqueredCount, totalCount]
  );

  const categoryBarOption: EChartsOption = useMemo(
    () => buildCategoryBarOption(categoryStats),
    [categoryStats]
  );

  const unitStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of filtered) map.set(m.unitTitle, (map.get(m.unitTitle) || 0) + m.marksLost);
    return Array.from(map.entries()).map(([unit, lost]) => ({ unit, lost }));
  }, [filtered]);

  const unitOption: EChartsOption = useMemo(() => buildUnitOption(unitStats), [unitStats]);

  const questionOption: EChartsOption = useMemo(() => buildQuestionOption(filtered), [filtered]);

  const heatmapOption: EChartsOption = useMemo(
    () => buildHeatmapOption(filtered, unitNames, categoryList),
    [filtered, unitNames, categoryList]
  );

  const studentOption: EChartsOption = useMemo(() => buildStudentOption(filtered), [filtered]);

  // ---------- Actions ----------
  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleConquered = async (id: string) => {
    const nextConquered = !conqueredIds.has(id);
    setConqueredIds((prev) => {
      const next = new Set(prev);
      if (nextConquered) next.add(id);
      else next.delete(id);
      return next;
    });
    if (!nextConquered) {
      setMistakes((prev) =>
        prev.map((m) =>
          m.id === id && m.progressNote === "Marked as conquered"
            ? { ...m, status: "MONITORED", progressNote: undefined }
            : m
        )
      );
    }
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      await fetch("/api/mistakes/resolve", {
        method: "POST",
        headers,
        body: JSON.stringify({ mistake_id: id, conquered: nextConquered }),
      });
    } catch {
      // optimistic state stays
    }
  };

  const visible = filtered.slice(0, visibleCount);
  const allExpanded = visible.length > 0 && visible.every((m) => expandedIds.has(m.id));

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const header = [
      "Student",
      "Task",
      "Type",
      "Unit",
      "Question",
      "Part",
      "Mistake Type",
      "Status",
      "Marks Lost",
      "Marks Available",
      "Date",
      "Examiner Reason",
    ];
    const rows = filtered.map((m) =>
      [
        m.studentName,
        m.paperTitle,
        TYPE_LABELS[m.assignmentType] || m.assignmentType,
        m.unitTitle,
        `Q${m.questionNumber}`,
        m.partLabel,
        m.categoryLabel,
        m.status,
        m.marksLost,
        m.marksAvailable,
        m.detectedAt,
        m.examinerReason,
      ]
        .map(esc)
        .join(",")
    );
    const blob = new Blob([[header.map(esc).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MarkWise_Mistake_Bank_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toggleType = (t: string) =>
    setTypeFilters((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  const toggleTask = (id: string) =>
    setAssignmentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chipCls =
    "inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-secondary text-white text-[11px] font-bold";
  const Chip = ({ label, onClear }: { label: string; onClear: () => void }) => (
    <span className={chipCls}>
      {label}
      <button
        type="button"
        onClick={onClear}
        className="w-4 h-4 rounded-full bg-white/20 hover:bg-white/35 flex items-center justify-center cursor-pointer"
        aria-label={`Remove ${label}`}
      >
        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </span>
  );

  if (isParent) {
    return (
      <ParentMistakeSummaryView
        mistakes={enriched}
        isLoading={isLoading}
        error={error}
      />
    );
  }

  const hasData = enriched.length > 0;
  const showStudentChart = !isStudent && studentFilter === "ALL" && studentNames.length >= 2;

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Adaptive Error Memory
            </span>
            {activeCohort && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {activeCohort.name} · {activeCohort.subject_code}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isStudent ? "My Mistake Bank" : "Cohort Mistake Bank"}
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Search, filter by any task you created, and watch whether students fix their mistakes from one task to the next.
          </p>
        </div>

        {hasData && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCharts((v) => !v)}
              className="h-10 px-4 rounded-full bg-surface border border-border hover:bg-surface-hover text-xs font-bold text-foreground cursor-pointer"
            >
              {showCharts ? "Hide Charts" : "Show Charts"}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="h-10 px-4 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Export CSV
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Analyzing mistake patterns..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            type="button"
            onClick={fetchAll}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : !hasData ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <div className="w-14 h-14 rounded-3xl bg-secondary-light flex items-center justify-center mb-4">
            <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-extrabold text-foreground">No Mistakes Recorded Yet</h3>
          <p className="text-xs text-muted max-w-sm mt-1.5">
            Once student papers are graded in the Grading Queue, lost-mark questions and recurring pitfalls will appear here automatically.
          </p>
        </div>
      ) : (
        <>
          {/* ======= KPI cards ======= */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0 }}
              className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Tracked Pitfalls</p>
                <p className="text-2xl font-black text-foreground mt-1">{totalCount}</p>
              </div>
              <span className="w-10 h-10 rounded-2xl bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.05 }}
              className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">Repeated Patterns</p>
                <p className="text-2xl font-black text-rose-600 mt-1">{repeatedCount}</p>
              </div>
              <span className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.1 }}
              className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">Recoverable Marks</p>
                <p className="text-2xl font-black text-primary mt-1">-{totalLost} pts</p>
              </div>
              <span className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.15 }}
              className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">Conquered / Improved</p>
                <p className="text-2xl font-black text-emerald-600 mt-1">{conqueredCount}</p>
              </div>
              <span className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </span>
            </motion.div>
          </div>

          {/* ======= Search + Filter unified control card ======= */}
          <div className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {/* Autocomplete search */}
              <div ref={searchRef} className="relative flex-1">
                <span className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  placeholder="Search students, mistake types, units, tasks…"
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setHighlightIdx(0);
                    setSearchFocused(true);
                    setVisibleCount(10);
                  }}
                  onFocus={() => setSearchFocused(true)}
                  onKeyDown={onSearchKey}
                  className="w-full h-10 pl-11 pr-10 rounded-full bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary focus:ring-2 focus:ring-secondary/10 outline-hidden transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute inset-y-0 right-3 my-auto w-6 h-6 rounded-full hover:bg-surface-hover flex items-center justify-center text-muted cursor-pointer"
                    aria-label="Clear search"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}

                <AnimatePresence>
                  {searchFocused && suggestions.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      className="absolute left-0 right-0 mt-2 z-40 rounded-2xl bg-surface border border-border shadow-2xl p-1.5 max-h-80 overflow-y-auto no-scrollbar"
                    >
                      {!searchQuery.trim() && (
                        <p className="px-3 pt-1.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-muted">
                          Suggested
                        </p>
                      )}
                      {suggestions.map((s, i) => (
                        <button
                          key={`${s.kind}_${s.value}_${i}`}
                          type="button"
                          onMouseEnter={() => setHighlightIdx(i)}
                          onClick={() => applySuggestion(s)}
                          className={`w-full px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            i === highlightIdx ? "bg-secondary-light" : "hover:bg-background"
                          }`}
                        >
                          <span className="min-w-0 flex items-center gap-2.5">
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider ${
                                s.kind === "text"
                                  ? "bg-surface-hover text-muted"
                                  : s.kind === "student"
                                  ? "bg-secondary text-white"
                                  : s.kind === "category"
                                  ? "bg-rose-500/15 text-rose-600"
                                  : s.kind === "unit"
                                  ? "bg-emerald-500/15 text-emerald-700"
                                  : "bg-primary/15 text-primary"
                              }`}
                            >
                              {KIND_LABEL[s.kind]}
                            </span>
                            <span className="text-xs font-semibold text-foreground truncate">
                              <Highlight text={s.label} q={s.kind === "text" ? "" : searchQuery} />
                            </span>
                          </span>
                          {s.sub && (
                            <span className="text-[10px] font-bold text-muted shrink-0">{s.sub}</span>
                          )}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Filter button + dropdown */}
              <div ref={filterRef} className="relative">
                <button
                  type="button"
                  onClick={() => setFilterOpen((v) => !v)}
                  className={`h-10 px-4 rounded-full border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                    filterOpen || activeFilterCount > 0
                      ? "bg-secondary text-white border-secondary"
                      : "bg-background text-foreground border-border hover:bg-surface-hover"
                  }`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />
                  </svg>
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-white text-[10px] font-extrabold flex items-center justify-center">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {filterOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.98 }}
                      transition={{ duration: 0.16 }}
                      className="absolute left-0 lg:right-0 lg:left-auto mt-2 z-40 w-[min(92vw,380px)] rounded-3xl bg-surface border border-border shadow-2xl p-4 space-y-4"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-extrabold text-foreground">Filter mistakes</p>
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="text-[11px] font-bold text-muted hover:text-foreground underline cursor-pointer"
                        >
                          Clear all
                        </button>
                      </div>

                      {/* Task type */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                          Task Type
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {TYPE_ORDER.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => toggleType(t)}
                              className={`px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                                typeFilters.includes(t)
                                  ? "bg-primary text-white border-primary"
                                  : "bg-background text-muted border-border hover:text-foreground"
                              }`}
                            >
                              {TYPE_LABELS[t]}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Mistake type */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                          Mistake Type
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {categoryList.map((c) => (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => setCategoryFilter((prev) => (prev === c.key ? "ALL" : c.key))}
                              className={`px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                                categoryFilter === c.key
                                  ? "bg-rose-600 text-white border-rose-600"
                                  : "bg-background text-muted border-border hover:text-foreground"
                              }`}
                            >
                              {c.label} · {c.count}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Created tasks */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
                          Created Tasks ({tasksList.length})
                        </p>
                        {tasksList.length === 0 ? (
                          <p className="text-xs text-muted py-2">No tasks found for this cohort.</p>
                        ) : (
                          <div className="max-h-52 overflow-y-auto no-scrollbar space-y-3 pr-0.5">
                            {TYPE_ORDER.map((t) => {
                              const group = tasksList.filter((x) => x.type === t);
                              if (group.length === 0) return null;
                              return (
                                <div key={t}>
                                  <p className="text-[10px] font-bold text-muted mb-1">{TYPE_LABELS[t]}s</p>
                                  <div className="space-y-1">
                                    {group.map((task) => {
                                      const on = assignmentIds.has(task.id);
                                      return (
                                        <button
                                          key={task.id}
                                          type="button"
                                          onClick={() => toggleTask(task.id)}
                                          className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer border transition-all ${
                                            on
                                              ? "bg-secondary-light border-secondary/40"
                                              : "bg-background border-transparent hover:border-border"
                                          }`}
                                        >
                                          <span className="flex items-center gap-2.5 min-w-0">
                                            <span
                                              className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                                on ? "bg-secondary border-secondary" : "border-border bg-surface"
                                              }`}
                                            >
                                              {on && (
                                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3.2} d="M5 13l4 4L19 7" />
                                                </svg>
                                              )}
                                            </span>
                                            <span className="text-xs font-semibold text-foreground truncate">
                                              {task.title}
                                            </span>
                                          </span>
                                          <span className="text-[10px] font-extrabold text-muted shrink-0">
                                            {task.count} {task.count === 1 ? "mistake" : "mistakes"}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => setFilterOpen(false)}
                          className="px-5 py-2 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
                        >
                          Show {filtered.length} result{filtered.length === 1 ? "" : "s"}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Inline dropdowns */}
              {!isStudent && (
                <div className="min-w-[180px]">
                  <RoundedDropdown
                    options={studentOptions}
                    value={studentFilter}
                    onChange={setStudentFilter}
                    className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:bg-background [&>button]:text-xs"
                  />
                </div>
              )}
              <div className="min-w-[210px]">
                <RoundedDropdown
                  options={taskOptions}
                  value={selectedTaskDropdownValue}
                  onChange={(val) => {
                    if (val === "ALL") {
                      setAssignmentIds(new Set());
                    } else {
                      setAssignmentIds(new Set([val]));
                    }
                    setVisibleCount(10);
                  }}
                  className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:bg-background [&>button]:text-xs"
                />
              </div>
              <div className="min-w-[200px]">
                <RoundedDropdown
                  options={unitOptions}
                  value={unitFilter}
                  onChange={setUnitFilter}
                  className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:bg-background [&>button]:text-xs"
                />
              </div>
            </div>

            {/* Quick Task Type Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setTypeFilters([])}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                  typeFilters.length === 0
                    ? "bg-secondary text-white border-secondary"
                    : "bg-background text-muted border-border hover:text-foreground"
                }`}
              >
                All Types
              </button>
              {TYPE_ORDER.map((t) => {
                const active = typeFilters.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleType(t)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                      active
                        ? "bg-primary text-white border-primary"
                        : "bg-background text-muted border-border hover:text-foreground"
                    }`}
                  >
                    {TYPE_LABELS[t]}
                  </button>
                );
              })}
            </div>

            {/* Status pills + sort + active chips */}
            <div className="pt-3 border-t border-border/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {activeFilterCount === 0 && (
                  <span className="text-[11px] font-semibold text-muted">
                    Showing all tracked mistakes
                  </span>
                )}
                {studentFilter !== "ALL" && !isStudent && (
                  <Chip label={studentFilter} onClear={() => setStudentFilter("ALL")} />
                )}
                {unitFilter !== "ALL" && <Chip label={unitFilter} onClear={() => setUnitFilter("ALL")} />}
                {categoryFilter !== "ALL" && (
                  <Chip
                    label={categoryList.find((c) => c.key === categoryFilter)?.label || categoryFilter}
                    onClear={() => setCategoryFilter("ALL")}
                  />
                )}
                {typeFilters.map((t) => (
                  <Chip key={t} label={TYPE_LABELS[t] || t} onClear={() => toggleType(t)} />
                ))}
                {Array.from(assignmentIds).map((id) => (
                  <Chip
                    key={id}
                    label={truncate(tasksList.find((t) => t.id === id)?.title || "Task", 22)}
                    onClear={() => toggleTask(id)}
                  />
                ))}
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-[11px] font-bold text-muted hover:text-foreground underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center h-10 bg-background border border-border rounded-full p-1 gap-1">
                  {(
                    [
                      { id: "recent", label: "Recent" },
                      { id: "lost", label: "Most Lost" },
                      { id: "repeated", label: "Repeated First" },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSortBy(s.id)}
                      className={`h-full px-3 rounded-full text-[11px] font-bold cursor-pointer transition-all ${
                        sortBy === s.id ? "bg-primary text-white shadow-2xs" : "text-muted hover:text-foreground"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center h-10 bg-background border border-border rounded-full p-1 gap-1">
                  {(["ALL", "REPEATED", "MONITORED", "CONQUERED"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusFilter(s)}
                      className={`h-full px-3 rounded-full text-[11px] font-bold cursor-pointer transition-all capitalize ${
                        statusFilter === s
                          ? s === "REPEATED"
                            ? "bg-rose-600 text-white shadow-2xs"
                            : s === "CONQUERED"
                            ? "bg-emerald-600 text-white shadow-2xs"
                            : "bg-secondary text-white shadow-2xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      {s === "ALL" ? "All" : s.charAt(0) + s.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ======= Insight banner + Mascot slot ======= */}
          {topInsight && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="p-4 rounded-3xl bg-secondary text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md overflow-hidden relative"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src="/assets/mistake-mascot.png"
                    alt="Study Coach Mascot"
                    className="w-12 h-12 object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                      if (fallback) fallback.style.display = "flex";
                    }}
                  />
                  <span className="hidden items-center justify-center text-primary">
                    <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                    </svg>
                  </span>
                </div>
                <p className="text-xs leading-relaxed">
                  <span className="font-extrabold">Top insight:</span> <b className="text-primary">{topInsight.label}</b>{" "}
                  accounts for <b>{topInsight.pct}%</b> of lost marks ({topInsight.lost} pts) in this view. Fixing it is the fastest way to raise scores.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const key = categoryList.find((c) => c.label === topInsight.label)?.key;
                  if (key) setCategoryFilter(key);
                }}
                className="px-4 py-2 rounded-full bg-primary text-white text-xs font-bold cursor-pointer shrink-0 self-start sm:self-center hover:brightness-110 transition-all"
              >
                Focus on it →
              </button>
            </motion.div>
          )}

          {/* ======= Student spotlight ======= */}
          {spotlight && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="w-12 h-12 rounded-2xl bg-secondary text-white text-lg font-black flex items-center justify-center shrink-0">
                    {spotlight.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Student Spotlight</p>
                    <h2 className="text-lg font-extrabold text-foreground">{spotlight.name}</h2>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 flex-1 md:max-w-2xl">
                  <div className="p-3 rounded-2xl bg-background border border-border/70">
                    <p className="text-[10px] font-bold text-muted uppercase">Graded Tasks</p>
                    <p className="text-lg font-black text-foreground">{spotlight.tasks}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-background border border-border/70">
                    <p className="text-[10px] font-bold text-muted uppercase">First → Latest</p>
                    <p className="text-lg font-black text-foreground">
                      -{spotlight.first} → -{spotlight.last}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-background border border-border/70">
                    <p className="text-[10px] font-bold text-muted uppercase">Trend</p>
                    <p
                      className={`text-lg font-black ${
                        spotlight.improving === null
                          ? "text-muted"
                          : spotlight.improving
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {spotlight.improving === null
                        ? "Need 2+ tasks"
                        : spotlight.improving
                        ? `Improving (${spotlight.delta <= 0 ? "" : "+"}${spotlight.delta})`
                        : `Declining (+${spotlight.delta})`}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-background border border-border/70">
                    <p className="text-[10px] font-bold text-muted uppercase">Biggest Weakness</p>
                    <p className="text-xs font-extrabold text-foreground leading-snug">{spotlight.topCategory}</p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ======= Charts ======= */}
          <MistakeChartsGrid
            show={showCharts && filtered.length > 0}
            filteredTimeline={filteredTimeline}
            showStudentChart={showStudentChart}
            progressionOption={progressionOption}
            donutOption={donutOption}
            categoryBarOption={categoryBarOption}
            unitOption={unitOption}
            questionOption={questionOption}
            heatmapOption={heatmapOption}
            studentOption={studentOption}
          />

          {/* ======= Mistake list ======= */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-muted">
              Showing <span className="text-foreground">{Math.min(visibleCount, filtered.length)}</span> of{" "}
              <span className="text-foreground">{filtered.length}</span> mistakes
            </p>
            {visible.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedIds(allExpanded ? new Set() : new Set(visible.map((m) => m.id)))
                }
                className="px-4 py-1.5 rounded-full bg-surface border border-border hover:bg-surface-hover text-xs font-bold text-foreground cursor-pointer"
              >
                {allExpanded ? "Collapse All" : "Expand All"}
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-bold text-muted">No mistakes match your current filters.</p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {visible.map((m) => (
                <MistakeCard
                  key={m.id}
                  mistake={m}
                  isExpanded={expandedIds.has(m.id)}
                  isConquered={conqueredIds.has(m.id)}
                  isStudent={isStudent}
                  searchQuery={searchQuery}
                  onToggleExpand={() => toggleExpand(m.id)}
                  onToggleConquered={() => toggleConquered(m.id)}
                  onOpenPlan={() => setActivePlanMistake(m)}
                />
              ))}

              {visibleCount < filtered.length && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 10)}
                    className="px-6 py-2.5 rounded-full bg-surface border border-border hover:bg-surface-hover text-xs font-bold text-foreground cursor-pointer"
                  >
                    Show 10 more ({filtered.length - visibleCount} left)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Action Plan Modal */}
      <MistakeActionModal mistake={activePlanMistake} onClose={() => setActivePlanMistake(null)} />
    </div>
  );
}
