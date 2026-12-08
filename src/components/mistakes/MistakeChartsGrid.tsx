"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { EChartsOption } from "echarts";
import { EChart } from "@/components/charts/EChart";
import type { MistakeTimelinePoint } from "@/lib/mistakeCategorizer";

interface MistakeChartsGridProps {
  show: boolean;
  filteredTimeline: MistakeTimelinePoint[];
  showStudentChart: boolean;
  progressionOption: EChartsOption;
  donutOption: EChartsOption;
  categoryBarOption: EChartsOption;
  unitOption: EChartsOption;
  questionOption: EChartsOption;
  heatmapOption: EChartsOption;
  studentOption: EChartsOption;
}

export function MistakeChartsGrid({
  show,
  filteredTimeline,
  showStudentChart,
  progressionOption,
  donutOption,
  categoryBarOption,
  unitOption,
  questionOption,
  heatmapOption,
  studentOption,
}: MistakeChartsGridProps) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-5 overflow-hidden"
        >
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.05 }}
              className="lg:col-span-2 p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2 mb-1">
                <div>
                  <h2 className="text-sm font-extrabold text-foreground">Mistake Progression Across Tasks</h2>
                  <p className="text-[11px] text-muted">
                    Marks lost (line) and mistake count (bars) per graded task, chronological. Lower is better.
                  </p>
                </div>
                {filteredTimeline.length >= 2 && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 ${
                      filteredTimeline[filteredTimeline.length - 1].marksLost <= filteredTimeline[0].marksLost
                        ? "bg-emerald-500/15 text-emerald-600"
                        : "bg-rose-500/15 text-rose-600"
                    }`}
                  >
                    {filteredTimeline[filteredTimeline.length - 1].marksLost <= filteredTimeline[0].marksLost
                      ? "Improving Trend"
                      : "Needs Attention"}
                  </span>
                )}
              </div>
              <EChart option={progressionOption} height={290} />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.12 }}
              className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-foreground">Mistake Status</h2>
              <p className="text-[11px] text-muted">Repeated vs monitored vs conquered</p>
              <EChart option={donutOption} height={290} />
            </motion.div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.18 }}
              className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-foreground">Top Mistake Categories</h2>
              <p className="text-[11px] text-muted">Red bars contain repeated patterns</p>
              <EChart option={categoryBarOption} height={270} />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.24 }}
              className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-foreground">Syllabus Unit Weakness</h2>
              <p className="text-[11px] text-muted">Marks lost per syllabus unit</p>
              <EChart option={unitOption} height={270} />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.3 }}
              className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-foreground">Marks Lost by Question</h2>
              <p className="text-[11px] text-muted">The costliest question is highlighted</p>
              <EChart option={questionOption} height={270} />
            </motion.div>
          </div>

          <div className={`grid grid-cols-1 gap-5 ${showStudentChart ? "lg:grid-cols-3" : ""}`}>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.36 }}
              className={`p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs ${
                showStudentChart ? "lg:col-span-2" : ""
              }`}
            >
              <h2 className="text-sm font-extrabold text-foreground">Unit × Mistake Type Heatmap</h2>
              <p className="text-[11px] text-muted">Darker cells show where a specific error costs the most marks</p>
              <EChart option={heatmapOption} height={310} />
            </motion.div>
            {showStudentChart && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.42 }}
                className="p-5 rounded-3xl bg-surface border border-border/80 shadow-2xs"
              >
                <h2 className="text-sm font-extrabold text-foreground">Students Needing Support</h2>
                <p className="text-[11px] text-muted">Marks lost per student · red = repeated mistakes</p>
                <EChart option={studentOption} height={310} />
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
