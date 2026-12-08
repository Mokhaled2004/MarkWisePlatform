"use client";

import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChart, CHART_COLORS } from "@/components/charts/EChart";

export interface AnalyticsReportItem {
  id: string;
  student_name: string;
  total_marks_awarded: number;
  total_marks_available: number;
  percentage: string;
  grade: string;
  report_data: Record<string, any> | null;
  teacher_score_override: number | null;
  submission_status: string;
  created_at: string;
  assignment_title: string;
  assignment_type: string;
}

function getEffectiveScore(r: AnalyticsReportItem): { awarded: number; avail: number; pct: number } {
  const awarded =
    r.teacher_score_override !== null && r.teacher_score_override !== undefined
      ? r.teacher_score_override
      : r.total_marks_awarded || 0;
  const avail = Math.max(1, r.total_marks_available || 75);
  const parsedPct = parseFloat(String(r.percentage || "").replace("%", ""));
  const pct = Number.isFinite(parsedPct)
    ? Math.round(parsedPct)
    : Math.round((awarded / avail) * 100);
  return { awarded, avail, pct };
}

export function ReportsAnalyticsCharts({
  reports,
  selectedAssignmentTitle,
}: {
  reports: AnalyticsReportItem[];
  isStudent: boolean;
  selectedAssignmentTitle: string | null;
}) {
  const uniqueAssignmentTitles = useMemo(
    () => Array.from(new Set(reports.map((r) => r.assignment_title))),
    [reports]
  );

  const isSingleAssignmentScope =
    Boolean(selectedAssignmentTitle) || uniqueAssignmentTitles.length === 1;
  const activeScopeTitle =
    selectedAssignmentTitle || (uniqueAssignmentTitles.length === 1 ? uniqueAssignmentTitles[0] : null);

  // Average score across current filtered reports
  const avgPct = useMemo(() => {
    if (reports.length === 0) return 0;
    const sum = reports.reduce((acc, r) => acc + getEffectiveScore(r).pct, 0);
    return Math.round(sum / reports.length);
  }, [reports]);

  // Axis stats: Question/Topic breakdown ONLY when scoped to a single assignment;
  // otherwise Assignment-by-Assignment average comparison (no mixing Q1 across different exams)
  const breakdownStats = useMemo(() => {
    if (isSingleAssignmentScope) {
      const topicMap = new Map<string, { label: string; awarded: number; max: number }>();
      for (const r of reports) {
        const qs = Array.isArray(r.report_data?.questions) ? r.report_data.questions : [];
        for (const q of qs) {
          const rawLabel =
            q.topic_tag ||
            q.topic ||
            q.paper_info?.topic ||
            (q.question_number ? `Q${q.question_number}` : "General");
          const label = String(rawLabel).trim() || "General";
          const awarded = Number(q.marks_awarded ?? q.awarded_marks ?? q.score ?? 0);
          const max = Number(q.max_marks ?? q.marks_available ?? q.total_marks ?? 0);
          if (max <= 0) continue;

          const cur = topicMap.get(label) || { label, awarded: 0, max: 0 };
          cur.awarded += awarded;
          cur.max += max;
          topicMap.set(label, cur);
        }
      }
      return Array.from(topicMap.values())
        .map((t) => ({
          label: t.label,
          pct: t.max > 0 ? Math.round((t.awarded / t.max) * 100) : 0,
          awarded: t.awarded,
          max: t.max,
        }))
        .slice(0, 8);
    }

    // Multi-assignment scope: compare each assignment's average %
    const asgMap = new Map<string, { label: string; sumPct: number; count: number }>();
    for (const r of reports) {
      const { pct } = getEffectiveScore(r);
      const cur = asgMap.get(r.assignment_title) || {
        label: r.assignment_title,
        sumPct: 0,
        count: 0,
      };
      cur.sumPct += pct;
      cur.count += 1;
      asgMap.set(r.assignment_title, cur);
    }
    return Array.from(asgMap.values())
      .map((a) => ({
        label: a.label,
        pct: Math.round(a.sumPct / a.count),
        awarded: a.count,
        max: 100,
      }))
      .slice(0, 8);
  }, [reports, isSingleAssignmentScope]);

  const sortedByPct = useMemo(
    () => [...breakdownStats].sort((a, b) => a.pct - b.pct),
    [breakdownStats]
  );
  const strongestItem = sortedByPct.length > 0 ? sortedByPct[sortedByPct.length - 1] : null;
  const weakestItem = sortedByPct.length > 1 ? sortedByPct[0] : null;

  // Grade Distribution for Donut
  const gradeCounts = useMemo(() => {
    const order = ["A*", "A", "B", "C", "D", "U"];
    const map = new Map<string, number>();
    for (const r of reports) {
      const g = (r.grade || "—").toUpperCase();
      map.set(g, (map.get(g) || 0) + 1);
    }
    const items: Array<{ name: string; value: number; color: string }> = [];
    const palette: Record<string, string> = {
      "A*": CHART_COLORS.emerald,
      A: "#22c55e",
      B: CHART_COLORS.amber,
      C: "#f59e0b",
      D: "#fb7185",
      U: CHART_COLORS.rose,
    };
    for (const key of order) {
      const val = map.get(key);
      if (val) items.push({ name: `Grade ${key}`, value: val, color: palette[key] || CHART_COLORS.plum });
    }
    for (const [key, val] of map.entries()) {
      if (!order.includes(key)) {
        items.push({ name: key === "—" ? "Ungraded" : key, value: val, color: CHART_COLORS.muted });
      }
    }
    return items;
  }, [reports]);

  // Chart 1: Radial Gauge
  const gaugeOption: EChartsOption = useMemo(
    () => ({
      series: [
        {
          type: "gauge",
          startAngle: 200,
          endAngle: -20,
          min: 0,
          max: 100,
          splitNumber: 5,
          radius: "92%",
          center: ["50%", "58%"],
          itemStyle: {
            color:
              avgPct >= 80
                ? CHART_COLORS.emerald
                : avgPct >= 60
                ? CHART_COLORS.amber
                : CHART_COLORS.rose,
          },
          progress: {
            show: true,
            width: 16,
            roundCap: true,
          },
          pointer: { show: false },
          axisLine: {
            roundCap: true,
            lineStyle: { width: 16, color: [[1, "#f1ebe3"]] },
          },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            distance: 22,
            color: CHART_COLORS.muted,
            fontSize: 10,
          },
          title: {
            show: true,
            offsetCenter: [0, "26%"],
            fontSize: 11,
            fontWeight: 700,
            color: CHART_COLORS.muted,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "-4%"],
            fontSize: 30,
            fontWeight: 900,
            color: CHART_COLORS.plum,
            formatter: "{value}%",
          },
          data: [
            {
              value: avgPct,
              name: activeScopeTitle ? "Paper Avg" : "Overall Avg",
            },
          ],
        },
      ],
    }),
    [avgPct, activeScopeTitle]
  );

  // Chart 2: Radar (when >= 3 items) or Nightingale Rose Pie (when < 3 items)
  const centerChartOption: EChartsOption = useMemo(() => {
    if (breakdownStats.length >= 3) {
      return {
        tooltip: {
          trigger: "item",
          backgroundColor: CHART_COLORS.plum,
          borderWidth: 0,
          textStyle: { color: "#fff", fontSize: 12 },
        },
        radar: {
          radius: "65%",
          center: ["50%", "52%"],
          indicator: breakdownStats.map((b) => ({
            name: b.label.length > 14 ? `${b.label.slice(0, 13)}…` : b.label,
            max: 100,
          })),
          splitNumber: 4,
          axisName: {
            color: CHART_COLORS.plum,
            fontSize: 10,
            fontWeight: 700,
          },
          splitArea: {
            areaStyle: {
              color: ["rgba(255,140,18,0.03)", "rgba(38,25,46,0.02)"],
            },
          },
          splitLine: { lineStyle: { color: CHART_COLORS.border } },
          axisLine: { lineStyle: { color: CHART_COLORS.border } },
        },
        series: [
          {
            type: "radar",
            data: [
              {
                value: breakdownStats.map((b) => b.pct),
                name: activeScopeTitle || "Assignments",
                symbol: "circle",
                symbolSize: 6,
                itemStyle: { color: CHART_COLORS.amber },
                lineStyle: { color: CHART_COLORS.amber, width: 2.5 },
                areaStyle: { color: "rgba(255, 140, 18, 0.22)" },
              },
            ],
          },
        ],
      };
    }

    // Fallback Nightingale Rose Pie if fewer than 3 axes
    const rosePalette = [CHART_COLORS.emerald, CHART_COLORS.amber, CHART_COLORS.plum];
    return {
      tooltip: {
        trigger: "item",
        backgroundColor: CHART_COLORS.plum,
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: "{b}: <b>{c}%</b>",
      },
      legend: {
        bottom: 0,
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: CHART_COLORS.muted, fontSize: 11 },
      },
      series: [
        {
          type: "pie",
          roseType: "area",
          radius: ["22%", "70%"],
          center: ["50%", "44%"],
          itemStyle: { borderRadius: 6, borderColor: "#fff", borderWidth: 2 },
          label: { show: true, formatter: "{c}%", fontSize: 11, fontWeight: 700 },
          data: breakdownStats.map((b, i) => ({
            name: b.label.length > 18 ? `${b.label.slice(0, 17)}…` : b.label,
            value: b.pct,
            itemStyle: { color: rosePalette[i % rosePalette.length] },
          })),
        },
      ],
    };
  }, [breakdownStats, activeScopeTitle]);

  // Chart 3: Grade Breakdown Donut
  const gradeDonutOption: EChartsOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        backgroundColor: CHART_COLORS.plum,
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: "{b}: <b>{c}</b> ({d}%)",
      },
      legend: {
        bottom: 0,
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: CHART_COLORS.muted, fontSize: 11 },
      },
      series: [
        {
          type: "pie",
          radius: ["52%", "76%"],
          center: ["50%", "44%"],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: "#fff", borderWidth: 2 },
          label: { show: false },
          data: gradeCounts.map((g) => ({
            name: g.name,
            value: g.value,
            itemStyle: { color: g.color },
          })),
        },
      ],
    }),
    [gradeCounts]
  );

  if (reports.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Scope Indicator + Insights */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-xs font-extrabold text-foreground">
            {activeScopeTitle
              ? `Diagnostic Breakdown: ${activeScopeTitle}`
              : "Overall Performance (Select an exam/paper below for question-level radar)"}
          </span>
        </div>

        {(strongestItem || weakestItem) && (
          <div className="flex items-center gap-2 flex-wrap">
            {strongestItem && (
              <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-[11px] font-bold">
                Best: {strongestItem.label} ({strongestItem.pct}%)
              </span>
            )}
            {weakestItem && (
              <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-700 text-[11px] font-bold">
                Focus: {weakestItem.label} ({weakestItem.pct}%)
              </span>
            )}
          </div>
        )}
      </div>

      {/* 3-Card Visual Grid: Gauge + Radar/Rose + Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-3 p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs">
          <div className="mb-1">
            <h3 className="text-sm font-extrabold text-foreground">Score Gauge</h3>
            <p className="text-[11px] text-muted">
              {activeScopeTitle ? "Selected paper average" : "Across filtered reports"}
            </p>
          </div>
          <EChart option={gaugeOption} height={230} />
        </div>

        <div className="lg:col-span-5 p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs">
          <div className="mb-1">
            <h3 className="text-sm font-extrabold text-foreground">
              {isSingleAssignmentScope ? "Question & Topic Radar" : "Assignment Comparison"}
            </h3>
            <p className="text-[11px] text-muted">
              {isSingleAssignmentScope
                ? "Accuracy radar across questions/topics in this paper"
                : "Average score across each exam, quiz, or paper"}
            </p>
          </div>
          <EChart option={centerChartOption} height={230} />
        </div>

        <div className="lg:col-span-4 p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs">
          <div className="mb-1">
            <h3 className="text-sm font-extrabold text-foreground">Grade Breakdown</h3>
            <p className="text-[11px] text-muted">
              Distribution across {reports.length} {reports.length === 1 ? "report" : "reports"}
            </p>
          </div>
          <EChart option={gradeDonutOption} height={230} />
        </div>
      </div>
    </div>
  );
}
