"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import type { EChartsOption } from "echarts";
import { EChart, CHART_COLORS } from "@/components/charts/EChart";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useTheme } from "@/lib/context/ThemeContext";

interface MergedHighlightCardProps {
  topHeight?: number;
  gap?: number;
  radius?: number;
}

interface ReportRow {
  percentage?: string | number | null;
  total_marks_awarded?: number | null;
  total_marks_available?: number | null;
}

interface MistakeRow {
  id: string;
  category: string;
  categoryLabel: string;
  marksLost: number;
  status: string;
}

interface WeakAreaSummary {
  category: string;
  label: string;
  shortLabel: string;
  marksLost: number;
  count: number;
}

function shortenCategoryLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes("omitted")) return "Omitted";
  if (lower.includes("formula") || lower.includes("algebra")) return "Formula";
  if (lower.includes("sign") || lower.includes("tail")) return "Sign";
  if (lower.includes("intermediate") || lower.includes("step")) return "Steps";
  if (lower.includes("rounding") || lower.includes("decimal") || lower.includes("sig")) return "Rounding";
  if (lower.includes("unit")) return "Units";
  if (lower.includes("graph") || lower.includes("sketch") || lower.includes("plot")) return "Graph";
  if (lower.includes("probab") || lower.includes("venn") || lower.includes("tree")) return "Prob.";
  if (lower.includes("interpret") || lower.includes("read")) return "Reading";
  const firstWord = label.split(/[\s/]+/)[0] || label;
  return firstWord.length > 8 ? `${firstWord.slice(0, 7)}…` : firstWord;
}

function getPredictedGrade(avg: number | null): string {
  if (avg === null) return "—";
  if (avg >= 80) return "A*";
  if (avg >= 70) return "A";
  if (avg >= 60) return "B";
  if (avg >= 50) return "C";
  if (avg >= 40) return "D";
  return "E";
}

export function MergedHighlightCard({
  topHeight = 176,
  gap = 20,
  radius = 24,
}: MergedHighlightCardProps) {
  const { isTeacher, role } = useAuth();
  const { activeCohortId } = useCohort();
  const { theme } = useTheme();
  const isStudent = !isTeacher && role === "student";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [avgPct, setAvgPct] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState<number>(0);
  const [activeMistakes, setActiveMistakes] = useState<number>(0);
  const [conqueredMistakes, setConqueredMistakes] = useState<number>(0);
  const [totalMarksLost, setTotalMarksLost] = useState<number>(0);
  const [weakAreas, setWeakAreas] = useState<WeakAreaSummary[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const [repRes, misRes] = await Promise.all([
        fetch(`/api/reports?${params.toString()}`, { headers }),
        fetch(`/api/mistakes?${params.toString()}`, { headers }),
      ]);

      if (repRes.ok) {
        const repData = await repRes.json();
        const reports: ReportRow[] = Array.isArray(repData.reports) ? repData.reports : [];
        setReportCount(reports.length);

        const scores = reports
          .map((r) => {
            if (r.percentage !== null && r.percentage !== undefined) {
              const num = parseFloat(String(r.percentage).replace("%", ""));
              if (!Number.isNaN(num)) return num;
            }
            if (
              typeof r.total_marks_awarded === "number" &&
              typeof r.total_marks_available === "number" &&
              r.total_marks_available > 0
            ) {
              return (r.total_marks_awarded / r.total_marks_available) * 100;
            }
            return null;
          })
          .filter((v): v is number => v !== null);

        if (scores.length > 0) {
          const sum = scores.reduce((a, b) => a + b, 0);
          setAvgPct(Math.round((sum / scores.length) * 10) / 10);
        } else {
          setAvgPct(null);
        }
      }

      if (misRes.ok) {
        const misData = await misRes.json();
        const mistakes: MistakeRow[] = Array.isArray(misData.mistakes) ? misData.mistakes : [];
        const conquered = mistakes.filter((m) => m.status === "CONQUERED").length;
        const active = mistakes.length - conquered;
        setConqueredMistakes(conquered);
        setActiveMistakes(active);
        setTotalMarksLost(
          mistakes
            .filter((m) => m.status !== "CONQUERED")
            .reduce((acc, m) => acc + (m.marksLost || 0), 0)
        );

        const grouped = new Map<string, WeakAreaSummary>();
        for (const m of mistakes) {
          if (m.status === "CONQUERED") continue;
          const label = m.categoryLabel || m.category;
          const prev = grouped.get(m.category) || {
            category: m.category,
            label,
            shortLabel: shortenCategoryLabel(label),
            marksLost: 0,
            count: 0,
          };
          prev.marksLost += m.marksLost || 0;
          prev.count += 1;
          grouped.set(m.category, prev);
        }
        setWeakAreas(
          Array.from(grouped.values())
            .sort((a, b) => b.marksLost - a.marksLost || b.count - a.count)
            .slice(0, 5)
        );
      }
    } catch {
      // keep previous values on transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const weakAreasChartOption = useMemo<EChartsOption>(() => {
    const maxVal = Math.max(...weakAreas.map((w) => w.marksLost), 1);
    const palette =
      theme === "violet"
        ? { top: "#a78bfa", bottom: "#7c3aed", track: "#ebe4fc", emphasis: "#5b21b6", tooltip: "#5b21b6" }
        : theme === "mint"
        ? { top: "#34d399", bottom: "#10b981", track: "#dcf7ec", emphasis: "#047857", tooltip: "#047857" }
        : { top: "#ff9e2c", bottom: CHART_COLORS.amber, track: "#f2ede4", emphasis: CHART_COLORS.plum, tooltip: CHART_COLORS.plum };

    return {
      grid: {
        top: 10,
        right: 6,
        bottom: 24,
        left: 6,
        containLabel: false,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "none" },
        backgroundColor: palette.tooltip,
        borderColor: palette.tooltip,
        borderWidth: 0,
        padding: [8, 12],
        textStyle: {
          color: "#ffffff",
          fontSize: 11,
          fontFamily: "var(--font-anderson), system-ui, sans-serif",
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const item = first?.dataIndex !== undefined ? weakAreas[first.dataIndex] : undefined;
          if (!item) return "";
          return `<div style="font-weight:700;margin-bottom:2px;">${item.label}</div><div style="color:#ffaa4c;font-weight:700;">-${item.marksLost} marks lost</div><div style="opacity:0.8;font-size:10px;">${item.count} active ${item.count === 1 ? "mistake" : "mistakes"}</div>`;
        },
      },
      xAxis: {
        type: "category",
        data: weakAreas.map((w) => w.shortLabel),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: CHART_COLORS.muted,
          fontSize: 11,
          fontWeight: 600,
          margin: 10,
          fontFamily: "var(--font-anderson), system-ui, sans-serif",
        },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: Math.ceil(maxVal * 1.15),
        show: false,
      },
      series: [
        {
          type: "bar",
          barWidth: 26,
          barMinHeight: 12,
          showBackground: true,
          backgroundStyle: {
            color: palette.track,
            borderRadius: 10,
          },
          itemStyle: {
            borderRadius: [10, 10, 10, 10],
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: palette.top },
                { offset: 1, color: palette.bottom },
              ],
            },
          },
          emphasis: {
            itemStyle: {
              color: palette.emphasis,
            },
          },
          data: weakAreas.map((w) => w.marksLost),
        },
      ],
    };
  }, [weakAreas, theme]);

  // Build exact L-shaped SVG path with 24px convex outer corners + 24px concave inner corner
  const buildPath = (w: number, h: number) => {
    if (w < 100 || h < topHeight + gap + radius * 2) return "";
    const r = radius;
    const t = topHeight;
    const legX = Math.round((w + gap) / 3);
    const notchY = t;

    const x0 = 0.5;
    const y0 = 0.5;
    const xMax = w - 0.5;
    const yMax = h - 0.5;

    return [
      `M ${x0 + r} ${y0}`,
      `L ${xMax - r} ${y0}`,
      `A ${r} ${r} 0 0 1 ${xMax} ${y0 + r}`,
      `L ${xMax} ${yMax - r}`,
      `A ${r} ${r} 0 0 1 ${xMax - r} ${yMax}`,
      `L ${legX + r} ${yMax}`,
      `A ${r} ${r} 0 0 1 ${legX} ${yMax - r}`,
      `L ${legX} ${notchY + r}`,
      `A ${r} ${r} 0 0 0 ${legX - r} ${notchY}`,
      `L ${x0 + r} ${notchY}`,
      `A ${r} ${r} 0 0 1 ${x0} ${notchY - r}`,
      `L ${x0} ${y0 + r}`,
      `A ${r} ${r} 0 0 1 ${x0 + r} ${y0}`,
      `Z`,
    ].join(" ");
  };

  const pathD = buildPath(size.w, size.h);
  const grade = getPredictedGrade(avgPct);
  const totalMistakes = activeMistakes + conqueredMistakes;
  const conqueredPct =
    totalMistakes > 0 ? Math.round((conqueredMistakes / totalMistakes) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[380px] lg:min-h-[460px] pointer-events-none"
    >
      {/* Mobile / Tablet fallback */}
      <div className="lg:hidden pointer-events-auto w-full rounded-3xl bg-surface border border-border p-5 space-y-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
              {isStudent ? "Average Score" : "Class Average"}
            </span>
            <div className="text-3xl font-black text-foreground tabular-nums mt-1">
              {isLoading ? "—" : avgPct !== null ? `${avgPct}%` : "—"}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-[#ecfdf5] text-success border border-[#a7f3d0]">
            Grade {grade}
          </span>
        </div>

        <div className="pt-4 border-t border-border/60 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground">Top Weak Areas</span>
            <Link href="/dashboard/mistakes" className="text-[11px] font-bold text-primary hover:underline">
              Mistake Bank &rarr;
            </Link>
          </div>
          {weakAreas.length === 0 ? (
            <p className="text-xs text-muted">No unresolved weak areas yet.</p>
          ) : (
            <EChart option={weakAreasChartOption} height={175} />
          )}
        </div>
      </div>

      {/* Desktop seamless L-shaped SVG surface */}
      {size.w > 0 && pathD && (
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="hidden lg:block absolute inset-0 pointer-events-none drop-shadow-[0_1px_2px_rgba(38,25,46,0.04)]"
        >
          <path
            d={pathD}
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1"
          />
        </svg>
      )}

      {/* Desktop Content Layer */}
      <div className="hidden lg:grid grid-cols-3 grid-rows-[auto_1fr] relative z-10 w-full h-full">
        {/* Top Arm: Full-width 2-Column Split (Class Average + Mistake Summary) */}
        <div
          style={{ height: `${topHeight}px` }}
          className="col-span-3 p-5 grid grid-cols-2 gap-6 pointer-events-auto"
        >
          {/* Left Half: Class Average */}
          <div className="flex flex-col justify-between min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-2xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-success shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-muted uppercase tracking-wider block truncate">
                    {isStudent ? "Average Score" : "Class Average"}
                  </span>
                  <span className="text-[10px] text-muted/80 block truncate">
                    {reportCount > 0
                      ? `${reportCount} graded ${reportCount === 1 ? "paper" : "papers"}`
                      : "From AI corrections"}
                  </span>
                </div>
              </div>

              {avgPct !== null && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#ecfdf5] text-success border border-[#a7f3d0] shrink-0">
                  Grade {grade}
                </span>
              )}
            </div>

            <div className="space-y-2 my-1">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
                  {isLoading ? "—" : avgPct !== null ? `${avgPct}%` : "—"}
                </div>
                {avgPct !== null && (
                  <span className="text-[11px] font-mono font-bold text-success">
                    Est. {grade}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted-light overflow-hidden">
                <div
                  className="h-full rounded-full bg-success transition-all duration-500"
                  style={{
                    width: isLoading ? "30%" : avgPct !== null ? `${Math.max(8, avgPct)}%` : "8%",
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border/60 text-[11px] font-semibold">
              <span className="text-muted truncate">Verified parity</span>
              <Link
                href="/dashboard/reports"
                className="text-success font-bold hover:underline shrink-0"
              >
                Reports &rarr;
              </Link>
            </div>
          </div>

          {/* Right Half: Mistake Bank Overview */}
          <div className="flex flex-col justify-between min-w-0 border-l border-border/70 pl-6">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-2xl bg-primary-light border border-primary/20 flex items-center justify-center text-primary shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-muted uppercase tracking-wider block truncate">
                    Mistake Bank
                  </span>
                  <span className="text-[10px] text-muted/80 block truncate">
                    {totalMarksLost > 0 ? `-${totalMarksLost} marks lost` : "AI Mistake Tracker"}
                  </span>
                </div>
              </div>

              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-primary-light text-primary border border-primary/20 shrink-0">
                {conqueredPct}% Conquered
              </span>
            </div>

            <div className="space-y-2 my-1">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
                  {isLoading ? "—" : activeMistakes}
                  <span className="text-sm font-bold text-muted ml-1.5">
                    Active
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-muted">
                  {conqueredMistakes} resolved
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted-light overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{
                    width: isLoading
                      ? "30%"
                      : totalMistakes > 0
                      ? `${Math.max(10, conqueredPct)}%`
                      : "10%",
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border/60 text-[11px] font-semibold">
              <span className="text-muted truncate">Weak area breakdown</span>
              <Link
                href="/dashboard/mistakes"
                className="text-primary font-bold hover:underline shrink-0"
              >
                Open Bank &rarr;
              </Link>
            </div>
          </div>
        </div>

        {/* Right Vertical Leg: Apache ECharts Capsule Bar Chart */}
        <div
          style={{ marginTop: `${gap}px` }}
          className="col-start-2 col-span-2 p-5 pt-3 flex flex-col justify-between pointer-events-auto"
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                  Top Weak Areas
                </span>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-2xl font-black tracking-tight text-foreground tabular-nums">
                    {isLoading ? "—" : `-${totalMarksLost}`}
                  </span>
                  <span className="text-xs font-semibold text-muted">marks lost</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-background border border-border text-foreground shadow-2xs shrink-0">
                Top {weakAreas.length || 5}
              </span>
            </div>

            <div className="mt-2">
              {isLoading ? (
                <div className="h-[175px] flex items-end justify-between gap-3 px-2 pb-4 pt-6">
                  {[65, 90, 45, 75, 55].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-xl bg-muted-light/80 animate-pulse"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              ) : weakAreas.length === 0 ? (
                <div className="h-[175px] flex flex-col items-center justify-center text-center">
                  <p className="text-xs font-semibold text-foreground">No active weak areas</p>
                  <p className="text-[11px] text-muted mt-0.5">
                    All tracked mistakes are resolved or awaiting graded scripts.
                  </p>
                </div>
              ) : (
                <EChart option={weakAreasChartOption} height={175} />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2.5 border-t border-border/60 text-[11px] font-semibold">
            <span className="text-muted">Hover bars for breakdown</span>
            <Link
              href="/dashboard/mistakes"
              className="text-primary font-bold hover:underline shrink-0"
            >
              Mistake Bank &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
