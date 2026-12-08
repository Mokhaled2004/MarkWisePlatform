"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import type { EChartsOption } from "echarts";
import { EChart, CHART_COLORS } from "@/components/charts/EChart";
import { useCohort } from "@/lib/context/CohortContext";

interface ReportItem {
  id: string;
  assignment_title?: string | null;
  assignment_type?: string | null;
  percentage?: string | number | null;
  total_marks_awarded?: number | null;
  total_marks_available?: number | null;
  created_at?: string | null;
}

type TaskFilter = "all" | "exam" | "classified";

interface ProgressionPoint {
  label: string;
  fullTitle: string;
  dateLabel: string;
  avgScore: number;
  count: number;
}

export function ScoreProgressionCard() {
  const { activeCohortId } = useCohort();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchReports = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/reports?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setReports(Array.isArray(data.reports) ? data.reports : []);
      }
    } catch {
      // keep previous state on transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const points = useMemo<ProgressionPoint[]>(() => {
    const filtered = reports.filter((r) => {
      if (filter === "all") return true;
      const t = (r.assignment_type || "").toLowerCase();
      if (filter === "exam") return t === "exam" || t === "quiz";
      return t === "classified" || t === "pastpaper" || t === "classified_pastpaper";
    });

    // Sort chronologically ASC
    const sorted = [...filtered].sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return ta - tb;
    });

    // Group by assignment/task title + date so each point represents a task milestone
    const grouped = new Map<
      string,
      { title: string; dateLabel: string; scores: number[] }
    >();

    for (const r of sorted) {
      let score: number | null = null;
      if (r.percentage !== null && r.percentage !== undefined) {
        const parsed = parseFloat(String(r.percentage).replace("%", ""));
        if (!Number.isNaN(parsed)) score = parsed;
      } else if (
        typeof r.total_marks_awarded === "number" &&
        typeof r.total_marks_available === "number" &&
        r.total_marks_available > 0
      ) {
        score = (r.total_marks_awarded / r.total_marks_available) * 100;
      }
      if (score === null) continue;

      const title = (r.assignment_title || "Assessment").trim();
      const dateObj = r.created_at ? new Date(r.created_at) : null;
      const dateLabel =
        dateObj && !Number.isNaN(dateObj.getTime())
          ? dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" })
          : "Recent";

      const key = `${title}__${dateLabel}`;
      const existing = grouped.get(key) || { title, dateLabel, scores: [] };
      existing.scores.push(score);
      grouped.set(key, existing);
    }

    return Array.from(grouped.values())
      .slice(-10)
      .map((g) => {
        const avg = Math.round((g.scores.reduce((a, b) => a + b, 0) / g.scores.length) * 10) / 10;
        const shortTitle = g.title.length > 12 ? `${g.title.slice(0, 11)}…` : g.title;
        return {
          label: g.dateLabel !== "Recent" ? g.dateLabel : shortTitle,
          fullTitle: g.title,
          dateLabel: g.dateLabel,
          avgScore: avg,
          count: g.scores.length,
        };
      });
  }, [reports, filter]);

  const momentumDelta = useMemo(() => {
    if (points.length < 2) return null;
    const first = points[0].avgScore;
    const last = points[points.length - 1].avgScore;
    return Math.round((last - first) * 10) / 10;
  }, [points]);

  const chartOption = useMemo<EChartsOption>(() => {
    const scores = points.map((p) => p.avgScore);
    const maxScore = Math.max(...scores, 80);
    const minScore = Math.min(...scores, 20);
    const yMin = Math.max(0, Math.floor((minScore - 10) / 10) * 10);
    const yMax = Math.min(100, Math.ceil((maxScore + 10) / 10) * 10);

    return {
      animation: true,
      animationDuration: 1400,
      animationEasing: "cubicOut",
      grid: {
        top: 18,
        right: 16,
        bottom: 26,
        left: 36,
        containLabel: false,
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: CHART_COLORS.plum,
        borderColor: CHART_COLORS.plum,
        borderWidth: 0,
        padding: [10, 14],
        textStyle: {
          color: "#ffffff",
          fontSize: 11,
          fontFamily: "var(--font-anderson), system-ui, sans-serif",
        },
        axisPointer: {
          type: "line",
          lineStyle: {
            color: CHART_COLORS.emerald,
            width: 1.5,
            type: "dashed",
          },
        },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
          if (!pt) return "";
          return `<div style="font-weight:700;margin-bottom:3px;">${pt.fullTitle}</div><div style="color:#34d399;font-weight:800;font-size:13px;">${pt.avgScore}% avg</div><div style="opacity:0.78;font-size:10px;margin-top:2px;">${pt.dateLabel} · ${pt.count} ${pt.count === 1 ? "paper" : "papers"}</div>`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: points.map((p) => p.label),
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
        min: yMin,
        max: yMax,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: {
          lineStyle: {
            color: "#ebe3d7",
            type: "dashed",
            width: 1,
          },
        },
        axisLabel: {
          color: CHART_COLORS.muted,
          fontSize: 10,
          fontWeight: 600,
          formatter: "{value}%",
          fontFamily: "var(--font-anderson), system-ui, sans-serif",
        },
      },
      series: [
        {
          name: "Score",
          type: "line",
          smooth: 0.42,
          showSymbol: true,
          symbol: "circle",
          symbolSize: 8,
          itemStyle: {
            color: "#ffffff",
            borderColor: CHART_COLORS.emerald,
            borderWidth: 2.5,
          },
          emphasis: {
            scale: 1.4,
            itemStyle: {
              color: CHART_COLORS.emerald,
              borderColor: "#ffffff",
              borderWidth: 2,
              shadowBlur: 10,
              shadowColor: "rgba(16, 185, 129, 0.45)",
            },
          },
          lineStyle: {
            width: 3,
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: CHART_COLORS.plum },
                { offset: 0.55, color: "#0f766e" },
                { offset: 1, color: CHART_COLORS.emerald },
              ],
            },
          },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(16, 185, 129, 0.24)" },
                { offset: 0.7, color: "rgba(38, 25, 46, 0.06)" },
                { offset: 1, color: "rgba(255, 255, 255, 0.0)" },
              ],
            },
          },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: {
              color: "rgba(38, 25, 46, 0.18)",
              type: "dotted",
              width: 1,
            },
            label: {
              show: true,
              position: "insideEndTop",
              formatter: "Grade A (70%)",
              color: CHART_COLORS.muted,
              fontSize: 9,
              fontWeight: 700,
            },
            data: [{ yAxis: 70 }],
          },
          data: scores,
        },
      ],
    };
  }, [points]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="h-full min-h-[288px] rounded-3xl bg-surface border border-border p-5 sm:p-6 shadow-xs flex flex-col justify-between relative overflow-hidden"
    >
      {/* Subtle cool emerald + plum ambient glow */}
      <div className="pointer-events-none absolute -right-10 -top-10 w-40 h-40 rounded-full bg-success/8 blur-2xl" />

      {/* Header */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-secondary-light border border-secondary/15 flex items-center justify-center text-secondary shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"
              />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-foreground tracking-tight">
                Score Progression
              </h2>
              {momentumDelta !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    momentumDelta >= 0
                      ? "bg-[#ecfdf5] text-success border border-[#a7f3d0]"
                      : "bg-[#fef2f2] text-destructive border border-[#fecaca]"
                  }`}
                >
                  {momentumDelta >= 0 ? `+${momentumDelta}%` : `${momentumDelta}%`} trend
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted">
              Performance momentum across recent graded tasks
            </p>
          </div>
        </div>

        {/* Filter Pills (Plum active state, no orange) */}
        <div className="inline-flex items-center p-1 rounded-full bg-background border border-border self-start sm:self-auto">
          {(
            [
              { id: "all", label: "All" },
              { id: "exam", label: "Exams" },
              { id: "classified", label: "Classified" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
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
      </div>

      {/* Chart Area */}
      <div className="relative z-10 flex-1 flex items-center justify-center">
        {isLoading ? (
          <div className="w-full h-[205px] rounded-2xl bg-muted-light/50 animate-pulse flex items-center justify-center">
            <span className="text-xs font-semibold text-muted">Loading score trend...</span>
          </div>
        ) : points.length === 0 ? (
          <div className="w-full h-[205px] flex flex-col items-center justify-center text-center px-4">
            <div className="w-10 h-10 rounded-2xl bg-secondary-light text-secondary flex items-center justify-center mb-2">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
            <p className="text-xs font-bold text-foreground">No progression data yet</p>
            <p className="text-[11px] text-muted mt-0.5 max-w-xs">
              Grade at least one {filter === "all" ? "task" : filter} to plot score momentum over time.
            </p>
          </div>
        ) : (
          <EChart option={chartOption} height={205} />
        )}
      </div>
    </motion.div>
  );
}
