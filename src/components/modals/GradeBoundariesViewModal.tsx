"use client";

import { useEffect, useState } from "react";
import type { GradeBoundaries } from "@/lib/grade-boundaries";

interface GradeBoundariesViewModalProps {
  open: boolean;
  paperId: string | null;
  title?: string;
  studentScore?: number | null;
  studentGrade?: string | null;
  initialBoundaries?: GradeBoundaries | null;
  onClose: () => void;
}

interface TierRow {
  grade: string;
  min: number;
  max: number;
  color: string;
  barClass: string;
  badgeClass: string;
}

const TIER_STYLES: Record<string, { color: string; barClass: string; badgeClass: string }> = {
  "A*": {
    color: "#059669",
    barClass: "bg-emerald-600",
    badgeClass: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  },
  A: {
    color: "#10b981",
    barClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/10 text-emerald-700 border-emerald-500/25",
  },
  B: {
    color: "#2563eb",
    barClass: "bg-blue-500",
    badgeClass: "bg-blue-500/10 text-blue-700 border-blue-500/25",
  },
  C: {
    color: "#0284c7",
    barClass: "bg-sky-500",
    badgeClass: "bg-sky-500/10 text-sky-700 border-sky-500/25",
  },
  D: {
    color: "#f59e0b",
    barClass: "bg-amber-500",
    badgeClass: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  },
  E: {
    color: "#ea580c",
    barClass: "bg-orange-500",
    badgeClass: "bg-orange-500/15 text-orange-700 border-orange-500/30",
  },
  U: {
    color: "#e11d48",
    barClass: "bg-rose-400",
    badgeClass: "bg-rose-500/10 text-rose-700 border-rose-500/25",
  },
};

function buildTiers(gb: GradeBoundaries, fallbackMax: number): { maxMark: number; tiers: TierRow[] } {
  const maxMark = Math.max(1, Number(gb.max_mark || fallbackMax || 75));
  const order = ["A*", "A", "B", "C", "D", "E"] as const;
  const active = order
    .map((g) => ({ grade: g, val: gb[g] }))
    .filter((x): x is { grade: typeof order[number]; val: number } => x.val !== null && x.val !== undefined && Number.isFinite(Number(x.val)))
    .map((x) => ({ grade: x.grade, val: Number(x.val) }))
    .sort((a, b) => b.val - a.val);

  const tiers: TierRow[] = [];
  let upper = maxMark;
  for (const item of active) {
    tiers.push({
      grade: item.grade,
      min: item.val,
      max: upper,
      ...TIER_STYLES[item.grade],
    });
    upper = item.val - 1;
  }
  if (upper >= 0) {
    tiers.push({
      grade: "U",
      min: 0,
      max: upper,
      ...TIER_STYLES.U,
    });
  }
  return { maxMark, tiers };
}

export function GradeBoundariesViewModal({
  open,
  paperId,
  title,
  studentScore,
  studentGrade,
  initialBoundaries,
  onClose,
}: GradeBoundariesViewModalProps) {
  const [loading, setLoading] = useState(false);
  const [boundaries, setBoundaries] = useState<GradeBoundaries | null>(initialBoundaries ?? null);
  const [maxMark, setMaxMark] = useState<number>(75);
  const [metaTitle, setMetaTitle] = useState<string>("");

  useEffect(() => {
    if (!open || !paperId) return;
    if (initialBoundaries) {
      setBoundaries(initialBoundaries);
      setMaxMark(Number(initialBoundaries.max_mark || 75));
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setBoundaries(null);
    fetch(`/api/grading/papers/${encodeURIComponent(paperId)}/boundaries`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setBoundaries(data?.grade_boundaries || null);
        setMaxMark(Number(data?.total_marks || data?.grade_boundaries?.max_mark || 75));
        const label = [data?.unit_code, data?.session, data?.year]
          .filter(Boolean)
          .join(" · ");
        setMetaTitle(label);
      })
      .catch(() => {
        if (!cancelled) setBoundaries(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, paperId, initialBoundaries]);

  if (!open || !paperId) return null;

  const built = boundaries ? buildTiers(boundaries, maxMark) : null;
  const hasScore = typeof studentScore === "number" && Number.isFinite(studentScore);
  const scorePct = built && hasScore ? Math.max(0, Math.min(100, (studentScore / built.maxMark) * 100)) : null;

  let nextTierNote: string | null = null;
  if (built && hasScore) {
    const higher = [...built.tiers].reverse().find((t) => t.min > studentScore);
    if (higher) {
      const diff = Math.round((higher.min - studentScore) * 10) / 10;
      nextTierNote = `${diff} mark${diff === 1 ? "" : "s"} away from Grade ${higher.grade}`;
    } else if (built.tiers[0]) {
      nextTierNote = `Top grade achieved (${built.tiers[0].grade})!`;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#26192e]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[#26192e]/15 bg-[#fbf9f5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#26192e]/10 bg-white px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ff8c12]/15 text-[#ff8c12]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="8" r="6" />
                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
              </svg>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#26192e] truncate">
                Official Grade Boundaries
              </h3>
              <p className="text-[11px] font-medium text-[#26192e]/55 truncate">
                {title || metaTitle || paperId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#26192e]/50 transition-colors hover:bg-[#26192e]/5 hover:text-[#26192e] cursor-pointer"
            aria-label="Close"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs font-medium text-[#26192e]/60">
              <svg className="h-4 w-4 animate-spin text-[#ff8c12]" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              Loading official boundaries...
            </div>
          ) : !built ? (
            <div className="rounded-2xl border border-dashed border-[#26192e]/20 bg-white px-4 py-8 text-center">
              <p className="text-xs font-semibold text-[#26192e]">
                No custom boundaries added for this paper yet
              </p>
              <p className="mt-1 text-[11px] text-[#26192e]/55">
                Standard percentage thresholds are currently used to estimate grades.
              </p>
            </div>
          ) : (
            <>
              {hasScore && (
                <div className="flex items-center justify-between rounded-2xl border border-[#26192e]/10 bg-white px-4 py-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#26192e]/45">
                      Score on this paper
                    </p>
                    <p className="text-lg font-extrabold text-[#26192e]">
                      {studentScore} / {built.maxMark}{" "}
                      {studentGrade && (
                        <span className="ml-1.5 rounded-full bg-[#26192e] px-2.5 py-0.5 text-xs font-bold text-white align-middle">
                          Grade {studentGrade}
                        </span>
                      )}
                    </p>
                  </div>
                  {nextTierNote && (
                    <div className="flex items-center gap-1 rounded-full bg-[#ff8c12]/10 px-2.5 py-1 text-[11px] font-bold text-[#c26300]">
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                        <polyline points="16 7 22 7 22 13" />
                      </svg>
                      <span>{nextTierNote}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Horizontal visual mark scale */}
              <div className="space-y-1.5">
                <div className="relative h-4 w-full overflow-hidden rounded-full bg-[#26192e]/10 flex">
                  {[...built.tiers].reverse().map((t) => {
                    const widthPct = Math.max(2, ((t.max - t.min + 1) / (built.maxMark + 1)) * 100);
                    return (
                      <div
                        key={t.grade}
                        className={`${t.barClass} h-full border-r border-white/60 last:border-r-0`}
                        style={{ width: `${widthPct}%` }}
                        title={`Grade ${t.grade}: ${t.min}–${t.max}`}
                      />
                    );
                  })}
                  {scorePct !== null && (
                    <div
                      className="absolute top-0 bottom-0 w-1 bg-[#26192e] shadow-[0_0_0_2px_white]"
                      style={{ left: `calc(${scorePct}% - 2px)` }}
                      title={`Score: ${studentScore}`}
                    />
                  )}
                </div>
                <div className="flex justify-between text-[10px] font-semibold text-[#26192e]/45">
                  <span>0</span>
                  <span>{Math.round(built.maxMark / 2)}</span>
                  <span>{built.maxMark} marks</span>
                </div>
              </div>

              {/* Tier breakdown rows */}
              <div className="space-y-1.5">
                {built.tiers.map((t) => {
                  const isCurrent = hasScore && studentScore >= t.min && studentScore <= t.max;
                  const pctMin = Math.round((t.min / built.maxMark) * 100);
                  return (
                    <div
                      key={t.grade}
                      className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 transition-all ${
                        isCurrent
                          ? "border-[#26192e] bg-[#26192e] text-white shadow-sm"
                          : "border-[#26192e]/10 bg-white text-[#26192e]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex h-7 w-9 items-center justify-center rounded-lg border text-xs font-extrabold ${
                            isCurrent
                              ? "border-white/25 bg-white/15 text-white"
                              : t.badgeClass
                          }`}
                        >
                          {t.grade}
                        </span>
                        <span className="text-xs font-bold">
                          {t.min} – {t.max} marks
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-[#ff8c12] px-2 py-0.5 text-[10px] font-bold text-white">
                            You
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          isCurrent ? "text-white/75" : "text-[#26192e]/45"
                        }`}
                      >
                        {t.min === 0 ? `< ${built.tiers[built.tiers.length - 2]?.min ?? 0} marks` : `≥ ${pctMin}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[#26192e]/10 bg-white px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-[#26192e] px-5 text-xs font-bold text-white hover:bg-[#3a2846] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
