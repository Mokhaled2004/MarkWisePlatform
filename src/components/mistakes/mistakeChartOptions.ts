import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { CHART_COLORS as C } from "@/components/charts/EChart";
import type { MistakeTimelinePoint, TrackedMistake } from "@/lib/mistakeCategorizer";
import { TOOLTIP_BASE, TYPE_LABELS, truncate } from "./types";

export function buildProgressionOption(
  filteredTimeline: MistakeTimelinePoint[],
  multiStudent: boolean
): EChartsOption {
  const pts = [...filteredTimeline].sort((a, b) => a.timestamp - b.timestamp);
  const labels = pts.map((p) =>
    multiStudent
      ? `${p.studentName.split(" ")[0]} · ${truncate(p.paperTitle, 10)}`
      : truncate(p.paperTitle, 16)
  );
  return {
    grid: { left: 40, right: 40, top: 40, bottom: pts.length > 5 ? 60 : 40 },
    legend: {
      top: 0,
      right: 0,
      icon: "roundRect",
      itemWidth: 12,
      itemHeight: 6,
      textStyle: { color: C.muted, fontSize: 11 },
    },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: C.amber, type: "dashed" } },
      formatter: (params: any) => {
        const p = pts[params[0].dataIndex];
        if (!p) return "";
        return `<div style="font-weight:800;margin-bottom:4px">${p.paperTitle}</div>
          <div style="opacity:.75;margin-bottom:6px">${p.studentName} · ${TYPE_LABELS[p.assignmentType] || p.assignmentType} · ${p.date}</div>
          <div><span style="color:${C.amber}">●</span> Marks lost: <b>${p.marksLost}</b></div>
          <div><span style="color:#a89bb0">●</span> Mistakes: <b>${p.mistakeCount}</b></div>`;
      },
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { lineStyle: { color: C.border } },
      axisTick: { show: false },
      axisLabel: { color: C.muted, fontSize: 10, interval: 0, rotate: pts.length > 5 ? 28 : 0 },
    },
    yAxis: [
      {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: C.border, type: "dashed" } },
        axisLabel: { color: C.muted, fontSize: 10 },
      },
      {
        type: "value",
        minInterval: 1,
        splitLine: { show: false },
        axisLabel: { color: C.muted, fontSize: 10 },
      },
    ],
    series: [
      {
        name: "Mistakes",
        type: "bar",
        yAxisIndex: 1,
        barWidth: 16,
        itemStyle: { color: "rgba(38,25,46,0.14)", borderRadius: [8, 8, 0, 0] },
        data: pts.map((p) => p.mistakeCount),
      },
      {
        name: "Marks lost",
        type: "line",
        smooth: true,
        symbol: "circle",
        symbolSize: 10,
        lineStyle: { width: 3.5, color: C.amber, shadowColor: "rgba(255,140,18,0.4)", shadowBlur: 12 },
        itemStyle: { color: "#fff", borderColor: C.amber, borderWidth: 3 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: "rgba(255,140,18,0.38)" },
            { offset: 1, color: "rgba(255,140,18,0.02)" },
          ]),
        },
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { color: C.plum, type: "dashed", opacity: 0.5 },
          label: { color: C.plum, fontSize: 10, formatter: "avg {c}" },
          data: pts.length > 1 ? [{ type: "average" }] : [],
        },
        data: pts.map((p) => p.marksLost),
      },
    ],
  };
}

export function buildDonutOption(
  repeatedCount: number,
  monitoredCount: number,
  conqueredCount: number,
  totalCount: number
): EChartsOption {
  const data = [
    { name: "Repeated", value: repeatedCount, itemStyle: { color: C.rose } },
    { name: "Monitored", value: monitoredCount, itemStyle: { color: C.amber } },
    { name: "Conquered", value: conqueredCount, itemStyle: { color: C.emerald } },
  ].filter((d) => d.value > 0);
  return {
    tooltip: { ...TOOLTIP_BASE, trigger: "item", formatter: "{b}: <b>{c}</b> ({d}%)" },
    legend: {
      bottom: 0,
      icon: "circle",
      itemWidth: 9,
      itemHeight: 9,
      textStyle: { color: C.muted, fontSize: 11 },
    },
    title: {
      text: `${totalCount}`,
      subtext: totalCount === 1 ? "mistake" : "mistakes",
      left: "center",
      top: "36%",
      itemGap: 2,
      textStyle: {
        color: C.plum,
        fontSize: 26,
        fontWeight: 900,
      },
      subtextStyle: {
        color: C.muted,
        fontSize: 12,
        fontWeight: 700,
      },
    },
    series: [
      {
        type: "pie",
        radius: ["56%", "80%"],
        center: ["50%", "46%"],
        avoidLabelOverlap: true,
        padAngle: 3,
        itemStyle: { borderRadius: 10, borderColor: "#fff", borderWidth: 3 },
        label: { show: false },
        emphasis: { scale: true, scaleSize: 6 },
        data,
      },
    ],
  };
}

export function buildCategoryBarOption(
  categoryStats: Array<{ label: string; lost: number; count: number; repeated: number }>
): EChartsOption {
  const top = categoryStats.slice(0, 6).reverse();
  return {
    grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: "item",
      formatter: (p: any) => {
        const row = top[p.dataIndex];
        return `<b>${row.label}</b><br/>Marks lost: <b>${row.lost}</b><br/>Occurrences: <b>${row.count}</b>${
          row.repeated ? `<br/><span style="color:#fda4af">${row.repeated} repeated</span>` : ""
        }`;
      },
    },
    xAxis: { type: "value", show: false },
    yAxis: {
      type: "category",
      data: top.map((t) => truncate(t.label, 24)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: C.plum, fontSize: 11, fontWeight: 600 },
    },
    series: [
      {
        type: "bar",
        barWidth: 14,
        showBackground: true,
        backgroundStyle: { color: "rgba(38,25,46,0.05)", borderRadius: 8 },
        label: { show: true, position: "right", color: C.plum, fontWeight: 700, fontSize: 11, formatter: "-{c}" },
        data: top.map((t) => ({
          value: t.lost,
          itemStyle: {
            borderRadius: [0, 8, 8, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: t.repeated > 0 ? "#fb7185" : "#ffb25c" },
              { offset: 1, color: t.repeated > 0 ? C.rose : C.amber },
            ]),
          },
        })),
      },
    ],
  };
}

export function buildUnitOption(unitStats: Array<{ unit: string; lost: number }>): EChartsOption {
  if (unitStats.length >= 3) {
    const max = Math.max(1, ...unitStats.map((u) => u.lost)) * 1.2;
    return {
      tooltip: { ...TOOLTIP_BASE, trigger: "item" },
      radar: {
        radius: "62%",
        center: ["50%", "52%"],
        indicator: unitStats.map((u) => ({ name: truncate(u.unit, 18), max })),
        axisName: { color: C.muted, fontSize: 10 },
        splitArea: { areaStyle: { color: ["rgba(255,140,18,0.02)", "rgba(255,140,18,0.07)"] } },
        splitLine: { lineStyle: { color: C.border } },
        axisLine: { lineStyle: { color: C.border } },
      },
      series: [
        {
          type: "radar",
          symbolSize: 7,
          data: [
            {
              name: "Marks lost",
              value: unitStats.map((u) => u.lost),
              lineStyle: { color: C.amber, width: 2.5 },
              itemStyle: { color: C.amber },
              areaStyle: { color: "rgba(255,140,18,0.35)" },
            },
          ],
        },
      ],
    };
  }
  return {
    grid: { left: 36, right: 12, top: 24, bottom: 36 },
    tooltip: { ...TOOLTIP_BASE, trigger: "axis" },
    xAxis: {
      type: "category",
      data: unitStats.map((u) => truncate(u.unit, 16)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: C.border } },
      axisLabel: { color: C.muted, fontSize: 10 },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { color: C.border, type: "dashed" } },
      axisLabel: { color: C.muted, fontSize: 10 },
    },
    series: [
      {
        type: "bar",
        barWidth: 26,
        label: { show: true, position: "top", color: C.plum, fontWeight: 700 },
        itemStyle: {
          borderRadius: [10, 10, 0, 0],
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: C.amber },
            { offset: 1, color: C.plum },
          ]),
        },
        data: unitStats.map((u) => u.lost),
      },
    ],
  };
}

export function buildQuestionOption(filtered: TrackedMistake[]): EChartsOption {
  const map = new Map<number, number>();
  for (const m of filtered) map.set(m.questionNumber, (map.get(m.questionNumber) || 0) + m.marksLost);
  const rows = Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return {
    grid: { left: 36, right: 12, top: 28, bottom: 28 },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: "axis",
      formatter: (p: any) => `<b>Question ${p[0].name.replace("Q", "")}</b><br/>Marks lost: <b>${p[0].value}</b>`,
    },
    xAxis: {
      type: "category",
      data: rows.map((r) => `Q${r[0]}`),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: C.border } },
      axisLabel: { color: C.muted, fontSize: 11, fontWeight: 600 },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { color: C.border, type: "dashed" } },
      axisLabel: { color: C.muted, fontSize: 10 },
    },
    series: [
      {
        type: "bar",
        barWidth: 22,
        label: { show: true, position: "top", color: C.plum, fontWeight: 700, fontSize: 11 },
        data: rows.map((r) => ({
          value: r[1],
          itemStyle: {
            borderRadius: [8, 8, 0, 0],
            color:
              r[1] === max
                ? C.rose
                : new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: "#7c6a88" },
                    { offset: 1, color: C.plum },
                  ]),
          },
        })),
      },
    ],
  };
}

export function buildHeatmapOption(
  filtered: TrackedMistake[],
  unitNames: string[],
  categoryList: Array<{ key: string; label: string }>
): EChartsOption {
  const units = unitNames.filter((u) => filtered.some((m) => m.unitTitle === u));
  const cats = categoryList.filter((c) => filtered.some((m) => m.category === c.key));
  const cells: [number, number, number][] = [];
  let max = 1;
  units.forEach((u, xi) => {
    cats.forEach((c, yi) => {
      const v = filtered
        .filter((m) => m.unitTitle === u && m.category === c.key)
        .reduce((s, m) => s + m.marksLost, 0);
      if (v > max) max = v;
      cells.push([xi, yi, v]);
    });
  });
  return {
    grid: { left: 8, right: 16, top: 12, bottom: 52, containLabel: true },
    tooltip: {
      ...TOOLTIP_BASE,
      formatter: (p: any) =>
        `<b>${cats[p.value[1]]?.label}</b><br/>${units[p.value[0]]}<br/>Marks lost: <b>${p.value[2]}</b>`,
    },
    xAxis: {
      type: "category",
      data: units.map((u) => truncate(u, 18)),
      splitArea: { show: true, areaStyle: { color: ["#fff", "#fff"] } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: C.muted, fontSize: 10, interval: 0 },
    },
    yAxis: {
      type: "category",
      data: cats.map((c) => truncate(c.label, 26)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: C.plum, fontSize: 10, fontWeight: 600 },
    },
    visualMap: {
      min: 0,
      max,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemWidth: 12,
      itemHeight: 120,
      textStyle: { color: C.muted, fontSize: 10 },
      inRange: { color: ["#f6f1ea", "#ffd9a8", C.amber, C.rose] },
    },
    series: [
      {
        type: "heatmap",
        data: cells,
        itemStyle: { borderColor: "#fff", borderWidth: 3, borderRadius: 8 },
        label: {
          show: true,
          color: C.plum,
          fontWeight: 700,
          fontSize: 11,
          formatter: (p: any) => (p.value[2] > 0 ? String(p.value[2]) : ""),
        },
        emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.25)" } },
      },
    ],
  };
}

export function buildStudentOption(filtered: TrackedMistake[]): EChartsOption {
  const map = new Map<string, { lost: number; repeated: number }>();
  for (const m of filtered) {
    const e = map.get(m.studentName) || { lost: 0, repeated: 0 };
    e.lost += m.marksLost;
    if (m.status === "REPEATED") e.repeated += 1;
    map.set(m.studentName, e);
  }
  const rows = Array.from(map.entries())
    .sort((a, b) => b[1].lost - a[1].lost)
    .slice(0, 8)
    .reverse();
  return {
    grid: { left: 8, right: 44, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: "item",
      formatter: (p: any) => {
        const r = rows[p.dataIndex];
        return `<b>${r[0]}</b><br/>Marks lost: <b>${r[1].lost}</b><br/>Repeated patterns: <b>${r[1].repeated}</b>`;
      },
    },
    xAxis: { type: "value", show: false },
    yAxis: {
      type: "category",
      data: rows.map((r) => truncate(r[0], 16)),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: C.plum, fontSize: 11, fontWeight: 600 },
    },
    series: [
      {
        type: "bar",
        barWidth: 14,
        label: { show: true, position: "right", color: C.plum, fontWeight: 700, fontSize: 11, formatter: "-{c}" },
        data: rows.map((r) => ({
          value: r[1].lost,
          itemStyle: {
            borderRadius: [0, 8, 8, 0],
            color: r[1].repeated > 0 ? C.rose : C.plum,
          },
        })),
      },
    ],
  };
}
