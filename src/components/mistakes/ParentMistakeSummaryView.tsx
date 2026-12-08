"use client";

import { useMemo, useState } from "react";
import { TrackedMistake } from "@/lib/mistakeCategorizer";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";

const TYPE_LABELS: Record<string, string> = {
  ALL: "All Types",
  pastpaper: "Past Papers",
  exam: "Mock Exams",
  quiz: "Quizzes",
  classified: "Classified",
};

export function ParentMistakeSummaryView({
  mistakes,
  isLoading,
  error,
}: {
  mistakes: TrackedMistake[];
  isLoading: boolean;
  error: string | null;
}) {
  const studentNames = useMemo(
    () => Array.from(new Set(mistakes.map((m) => m.studentName))).sort(),
    [mistakes]
  );
  const [selectedStudent, setSelectedStudent] = useState<string>("ALL");
  const [selectedPaper, setSelectedPaper] = useState<string>("ALL");
  const [selectedType, setSelectedType] = useState<string>("ALL");

  const paperOptions: DropdownOption[] = useMemo(() => {
    const titles = Array.from(new Set(mistakes.map((m) => m.paperTitle))).sort();
    return [
      { value: "ALL", label: `All Exams & Papers (${titles.length})` },
      ...titles.map((t) => ({ value: t, label: t })),
    ];
  }, [mistakes]);

  const scopedMistakes = useMemo(() => {
    return mistakes.filter((m) => {
      if (selectedStudent !== "ALL" && m.studentName !== selectedStudent) return false;
      if (selectedPaper !== "ALL" && m.paperTitle !== selectedPaper) return false;
      if (selectedType !== "ALL" && m.assignmentType !== selectedType) return false;
      return true;
    });
  }, [mistakes, selectedStudent, selectedPaper, selectedType]);

  const summary = useMemo(() => {
    const active = scopedMistakes.filter((m) => m.status !== "CONQUERED");
    const conquered = scopedMistakes.filter((m) => m.status === "CONQUERED");
    const totalLost = active.reduce((s, m) => s + m.marksLost, 0);
    const totalCount = scopedMistakes.length;
    const resolvedPct = totalCount > 0 ? Math.round((conquered.length / totalCount) * 100) : 0;

    // Top mistake pattern
    const catMap = new Map<string, { label: string; count: number; lost: number; tip: string }>();
    for (const m of active) {
      const cur = catMap.get(m.categoryLabel) || {
        label: m.categoryLabel,
        count: 0,
        lost: 0,
        tip: m.actionRequired || m.goldenRule || "Review this topic with practice questions.",
      };
      cur.count += 1;
      cur.lost += m.marksLost;
      catMap.set(m.categoryLabel, cur);
    }
    const topPattern = Array.from(catMap.values()).sort((a, b) => b.lost - a.lost)[0] || null;

    // Top topics needing attention
    const unitMap = new Map<string, { unit: string; count: number; lost: number }>();
    for (const m of active) {
      const unit = m.unitTitle || "General";
      const cur = unitMap.get(unit) || { unit, count: 0, lost: 0 };
      cur.count += 1;
      cur.lost += m.marksLost;
      unitMap.set(unit, cur);
    }
    const weakTopics = Array.from(unitMap.values())
      .sort((a, b) => b.lost - a.lost)
      .slice(0, 3);

    return {
      activeCount: active.length,
      conqueredCount: conquered.length,
      totalCount,
      resolvedPct,
      totalLost,
      topPattern,
      weakTopics,
      activeItems: active.slice(0, 15),
    };
  }, [scopedMistakes]);

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="pb-6 border-b border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Parent Learning Summary
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Where Your Child Needs Help
          </h1>
          <p className="text-sm text-muted mt-1">
            A simple, plain-English overview of where marks were lost and what to practice next.
          </p>
        </div>

        {studentNames.length > 1 && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedStudent("ALL")}
              className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                selectedStudent === "ALL"
                  ? "bg-secondary text-white border-secondary"
                  : "bg-surface text-foreground border-border"
              }`}
            >
              All Children
            </button>
            {studentNames.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setSelectedStudent(name)}
                className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                  selectedStudent === name
                    ? "bg-secondary text-white border-secondary"
                    : "bg-surface text-foreground border-border"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Simple Filter Bar */}
      {!isLoading && mistakes.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="w-full md:w-72">
            <RoundedDropdown
              options={paperOptions}
              value={selectedPaper}
              onChange={setSelectedPaper}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(["ALL", "pastpaper", "exam", "quiz", "classified"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                  selectedType === t
                    ? "bg-secondary text-white border-secondary shadow-2xs"
                    : "bg-surface text-muted border-border hover:text-foreground"
                }`}
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="py-24 flex justify-center">
          <CatLoader size="lg" text="Preparing parent summary..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center text-sm font-bold text-destructive">
          {error}
        </div>
      ) : scopedMistakes.length === 0 ? (
        <div className="p-14 rounded-4xl bg-surface border border-dashed border-border text-center">
          <h3 className="text-lg font-extrabold text-foreground">No Matching Items</h3>
          <p className="text-xs text-muted max-w-md mx-auto mt-1.5">
            {mistakes.length === 0
              ? "No areas needing extra practice have been flagged yet from graded papers."
              : "No flagged mistakes match the selected exam or type filter."}
          </p>
        </div>
      ) : (
        <>
          {/* Plain-English Takeaway Banner */}
          {summary.topPattern && (
            <div className="p-5 sm:p-6 rounded-3xl bg-secondary text-white shadow-md space-y-2">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-primary block">
                Main Takeaway
              </span>
              <p className="text-sm sm:text-base font-bold leading-relaxed">
                Most lost marks ({summary.topPattern.lost} pts) came from{" "}
                <span className="text-primary">{summary.topPattern.label}</span>.
              </p>
              <p className="text-xs text-white/80 leading-relaxed">
                What helps most: {summary.topPattern.tip}
              </p>
            </div>
          )}

          {/* 3 Rich Summary KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Topics to Focus On */}
            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Topics to Focus On
                </span>
                <div className="w-8 h-8 rounded-xl bg-secondary-light text-secondary flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                </div>
              </div>
              {summary.weakTopics.length === 0 ? (
                <p className="text-sm font-bold text-emerald-600">No weak topics flagged</p>
              ) : (
                <div className="space-y-2">
                  {summary.weakTopics.map((t) => (
                    <div key={t.unit} className="flex items-center justify-between text-xs">
                      <span className="font-bold text-foreground truncate pr-2">{t.unit}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 font-extrabold text-[10px] shrink-0">
                        -{t.lost} pts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card 2: Needs Practice */}
            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Needs Practice
                </span>
                <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
              </div>
              <div className="my-2">
                <div className="flex items-baseline gap-2">
                  <p className="text-3xl font-black text-primary">{summary.activeCount}</p>
                  <span className="text-xs font-bold text-muted">
                    {summary.activeCount === 1 ? "item" : "items"}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-background overflow-hidden border border-border/60">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{
                      width: `${summary.totalCount > 0 ? Math.round((summary.activeCount / summary.totalCount) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
              <p className="text-xs text-muted">
                <strong className="text-foreground">{summary.totalLost} marks</strong> lost in this view
              </p>
            </div>

            {/* Card 3: Improved / Fixed */}
            <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Improved / Fixed
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
              <div className="my-2">
                <div className="flex items-baseline gap-2">
                  <p className="text-3xl font-black text-emerald-600">{summary.conqueredCount}</p>
                  <span className="text-xs font-bold text-emerald-700/80">
                    ({summary.resolvedPct}% resolved)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-background overflow-hidden border border-border/60">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${summary.resolvedPct}%` }}
                  />
                </div>
              </div>
              <p className="text-xs text-muted">Mistakes already resolved</p>
            </div>
          </div>

          {/* Simple List of What Happened */}
          <div className="bg-surface rounded-3xl border border-border/80 overflow-hidden shadow-2xs">
            <div className="p-5 border-b border-border/70">
              <h2 className="text-sm font-extrabold text-foreground">
                Recent Areas to Review ({summary.activeItems.length})
              </h2>
              <p className="text-xs text-muted">
                Simple breakdown of each question where marks were missed
              </p>
            </div>
            <div className="divide-y divide-border/60">
              {summary.activeItems.map((m) => (
                <div key={m.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold">
                        {m.categoryLabel}
                      </span>
                      <span className="text-xs font-extrabold text-foreground">
                        {m.paperTitle} &middot; Q{m.questionNumber} {m.partLabel}
                      </span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      <strong className="text-foreground">{m.unitTitle}:</strong> {m.examinerReason}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-700 border border-rose-500/20 text-xs font-extrabold">
                      Lost {m.marksLost} {m.marksLost === 1 ? "mark" : "marks"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
