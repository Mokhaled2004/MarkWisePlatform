"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

export const CHART_COLORS = {
  plum: "#26192e",
  amber: "#ff8c12",
  rose: "#e11d48",
  emerald: "#10b981",
  silk: "#fbf9f5",
  muted: "#716578",
  border: "#ebe3d7",
};

export function EChart({
  option,
  height = 280,
  className = "",
}: {
  option: EChartsOption;
  height?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.clear();
    chartRef.current.setOption({
      backgroundColor: "transparent",
      animation: true,
      animationThreshold: 2000,
      animationDuration: 1100,
      animationEasing: "cubicOut",
      animationDelay: (idx: number) => idx * 45,
      animationDurationUpdate: 650,
      animationEasingUpdate: "cubicInOut",
      ...option,
    });
  }, [option]);

  return <div ref={ref} className={className} style={{ width: "100%", height }} />;
}
