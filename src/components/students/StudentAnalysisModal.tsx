"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { CatLoader } from "@/components/ui/CatLoader";
import { EChart, CHART_COLORS as C } from "@/components/charts/EChart";
import { useToast } from "@/lib/context/NotificationContext";
import { ReportReviewModal } from "@/components/grading/ReportReviewModal";
import { PdfPreviewModal } from "@/components/reports/PdfPreviewModal";
import { loadStampConfig, applyStampToPdfBytes } from "@/lib/stamper";
import { annotateMarkedPaperPdf } from "@/lib/marked-paper";
import type { TrackedMistake } from "@/lib/mistakeCategorizer";
import { buildPdfFileName } from "@/lib/pdf-filename";

interface StudentReportRow {
  id: string;
  paperId?: string | null;
  assignmentPaperId?: string | null;
  subjectCode?: string | null;
  title: string;
  paperTitle: string;
  type: string;
  awarded: number;
  available: number;
  pctNum: number;
  percentage: string;
  grade: string;
  marksLost: number;
  status: string;
  date: string;
  teacherFeedback?: string | null;
  teacherScoreOverride?: number | null;
  reportData?: Record<string, any> | null;
  cohortName?: string | null;
}

interface AnalysisPayload {
  student_name: string;
  candidate_number: string | null;
  cohort_name: string | null;
  average_pct: number;
  trend_label: string;
  reports: StudentReportRow[];
  timeline: StudentReportRow[];
  mistakes: TrackedMistake[];
}

interface StudentAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  candidateNumber?: string | null;
  cohortId?: string | null;
  cohortName?: string | null;
}

const TYPE_LABELS: Record<string, string> = {
  pastpaper: "Past Paper",
  classified: "Classified HW",
  exam: "Mock Exam",
  quiz: "Quiz",
};

export function StudentAnalysisModal({
  isOpen,
  onClose,
  studentId,
  studentName,
  candidateNumber,
  cohortId,
  cohortName,
}: StudentAnalysisModalProps) {
  const { toast } = useToast();
  const [data, setData] = useState<AnalysisPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{
    open: boolean;
    title: string;
    subtitle?: string;
    url: string | null;
    fileName: string;
    loading: boolean;
  }>({ open: false, title: "", url: null, fileName: "", loading: false });

  const closePdfPreview = () => {
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return { open: false, title: "", url: null, fileName: "", loading: false };
    });
  };
  const [reviewRow, setReviewRow] = useState<StudentReportRow | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (studentId) params.set("student_id", studentId);
    if (studentName) params.set("student_name", studentName);
    if (cohortId) params.set("cohort_id", cohortId);

    const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
    fetch(`/api/students/analysis?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, studentId, studentName, cohortId]);

  const mistakes = data?.mistakes || [];
  const timeline = data?.timeline || [];
  const reports = data?.reports || [];

  const repeatedCount = mistakes.filter((m) => m.status === "REPEATED").length;
  const conqueredCount = mistakes.filter((m) => m.status === "CONQUERED").length;

  const groupedMistakes = useMemo(() => {
    const map = new Map<
      string,
      { label: string; count: number; marks_lost: number; golden_rule: string; repeated: boolean }
    >();
    for (const m of mistakes) {
      const cur = map.get(m.category) || {
        label: m.categoryLabel,
        count: 0,
        marks_lost: 0,
        golden_rule: m.goldenRule,
        repeated: false,
      };
      cur.count += 1;
      cur.marks_lost += m.marksLost;
      if (m.status === "REPEATED") cur.repeated = true;
      map.set(m.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.marks_lost - a.marks_lost);
  }, [mistakes]);

  const trajectoryOption: EChartsOption = useMemo(() => {
    return {
      grid: { left: 40, right: 40, top: 38, bottom: 32 },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: C.muted, fontSize: 11 },
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: C.plum,
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (params: any) => {
          const idx = Array.isArray(params) && params[0] ? params[0].dataIndex : 0;
          const row = timeline[idx];
          if (!row) return "";
          return `
            <div style="max-width:260px;white-space:normal;line-height:1.45">
              <div style="font-weight:800;margin-bottom:4px">${row.title}</div>
              <div>Score: <b>${row.awarded}/${row.available}</b> (${row.pctNum}% · Grade ${row.grade})</div>
              <div>Marks Lost: <b style="color:#fda4af">-${row.marksLost} pts</b></div>
              <div style="font-size:10px;opacity:0.75;margin-top:2px">${row.date}</div>
            </div>
          `;
        },
      },
      xAxis: {
        type: "category",
        data: timeline.map((t) =>
          t.title.length > 18 ? `${t.title.slice(0, 17)}…` : t.title
        ),
        axisLine: { lineStyle: { color: C.border } },
        axisTick: { show: false },
        axisLabel: { color: C.muted, fontSize: 10 },
      },
      yAxis: [
        {
          type: "value",
          min: 0,
          max: 100,
          axisLabel: { color: C.muted, fontSize: 10, formatter: "{value}%" },
          splitLine: { lineStyle: { color: C.border, type: "dashed" } },
        },
        {
          type: "value",
          min: 0,
          minInterval: 5,
          axisLabel: { color: C.muted, fontSize: 10, formatter: "-{value}" },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Marks Lost",
          type: "bar",
          yAxisIndex: 1,
          barMaxWidth: 26,
          itemStyle: { color: "rgba(225,29,72,0.22)", borderRadius: [8, 8, 0, 0] },
          data: timeline.map((t) => t.marksLost),
        },
        {
          name: "Score %",
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 11,
          lineStyle: { width: 3, color: C.amber },
          itemStyle: { color: "#fff", borderColor: C.amber, borderWidth: 3 },
          label: {
            show: timeline.length <= 6,
            position: "top",
            formatter: "{c}%",
            color: C.plum,
            fontWeight: 700,
            fontSize: 11,
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "rgba(255,140,18,0.28)" },
              { offset: 1, color: "rgba(255,140,18,0.02)" },
            ]),
          },
          data: timeline.map((t) => t.pctNum),
        },
      ],
    };
  }, [timeline]);

  const mistakeBarOption: EChartsOption = useMemo(() => {
    const top = groupedMistakes.slice(0, 5).reverse();
    return {
      grid: { left: 8, right: 48, top: 10, bottom: 10, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        confine: true,
        backgroundColor: C.plum,
        borderWidth: 0,
        textStyle: { color: "#fff", fontSize: 12 },
        formatter: (params: any) => {
          const idx = Array.isArray(params) && params[0] ? params[0].dataIndex : 0;
          const item = top[idx];
          if (!item) return "";
          return `
            <div style="max-width:280px;white-space:normal;line-height:1.45">
              <div style="font-weight:800;margin-bottom:4px">${item.label}</div>
              <div>Lost: <b style="color:#fdba74">-${item.marks_lost} pts</b> across <b>${item.count}</b> question${item.count === 1 ? "" : "s"}</div>
            </div>
          `;
        },
      },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        data: top.map((m) => (m.label.length > 24 ? `${m.label.slice(0, 23)}…` : m.label)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: C.plum, fontSize: 11, fontWeight: 600 },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          label: {
            show: true,
            position: "right",
            color: C.plum,
            fontWeight: 700,
            fontSize: 11,
            formatter: "-{c} pts",
          },
          data: top.map((m) => ({
            value: m.marks_lost,
            itemStyle: {
              borderRadius: [0, 8, 8, 0],
              color: m.repeated ? C.rose : C.amber,
            },
          })),
        },
      ],
    };
  }, [groupedMistakes]);

  const previewParentPdf = async (r: StudentReportRow) => {
    const key = `parent_${r.id}`;
    const fileName = buildPdfFileName(studentName, r.title, "Parent_Report");
    setDownloadingKey(key);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Parent Summary PDF — ${studentName}`,
        subtitle: r.title,
        url: null,
        fileName,
        loading: true,
      };
    });
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/reports/${encodeURIComponent(r.id)}/parent-pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to generate Parent PDF");
      const rawBytes = new Uint8Array(await res.arrayBuffer());
      const stampConfig = loadStampConfig();
      const finalBytes = stampConfig.enabled
        ? await applyStampToPdfBytes(rawBytes, stampConfig, {
            marks: r.awarded,
            total: r.available,
            grade: r.grade,
          })
        : rawBytes;
      const pdfBlob = new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" });
      const objUrl = URL.createObjectURL(pdfBlob);
      setPdfPreview((prev) => ({ ...prev, url: objUrl, loading: false }));
    } catch (err: unknown) {
      closePdfPreview();
      toast.error(
        "Parent PDF Failed",
        err instanceof Error ? err.message : "Make sure the Python backend is running."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const previewMarkedPaper = async (r: StudentReportRow) => {
    const key = `marked_${r.id}`;
    const fileName = buildPdfFileName(studentName, r.title, "Marked_Paper");
    setDownloadingKey(key);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Marked Paper (Red Ink + Stamp) — ${studentName}`,
        subtitle: r.title,
        url: null,
        fileName,
        loading: true,
      };
    });
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/reports/source-file?id=${encodeURIComponent(r.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Original paper file not found" }));
        throw new Error(err.error || "Original paper file not found");
      }
      const sourceMime = res.headers.get("content-type") || "application/pdf";
      const sourceBytes = new Uint8Array(await res.arrayBuffer());
      const stampConfig = loadStampConfig();
      const finalBytes = await annotateMarkedPaperPdf({
        sourceBytes,
        sourceMime,
        reportData: r.reportData || {},
        marks: r.awarded,
        total: r.available,
        grade: r.grade,
        teacherFeedback: r.teacherFeedback,
        stampConfig,
        paperId: r.assignmentPaperId || r.paperId,
        studentName,
        candidateNumber,
        assignmentTitle: r.title,
        subjectCode: r.subjectCode,
      });
      const pdfBlob = new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" });
      const objUrl = URL.createObjectURL(pdfBlob);
      setPdfPreview((prev) => ({ ...prev, url: objUrl, loading: false }));
    } catch (err: unknown) {
      closePdfPreview();
      toast.error(
        "Marked Paper Unavailable",
        err instanceof Error ? err.message : "Could not annotate student paper."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadSummaryPdf = async () => {
    if (!data) return;
    const fileName = buildPdfFileName(data.student_name || studentName, cohortName || data.cohort_name || "Progress", "Progress_Summary");
    setDownloadingKey("summary");
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Student Progress Summary — ${studentName}`,
        subtitle: cohortName || data.cohort_name || undefined,
        url: null,
        fileName,
        loading: true,
      };
    });
    try {
      const res = await fetch("/api/reports/student-progress-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: data.student_name || studentName,
          candidate_number: data.candidate_number || candidateNumber,
          cohort_name: data.cohort_name || cohortName,
          average_pct: data.average_pct,
          trend_label: data.trend_label,
          repeated_count: repeatedCount,
          conquered_count: conqueredCount,
          reports: reports.map((r) => ({
            title: r.title,
            type: TYPE_LABELS[r.type] || r.type,
            awarded: r.awarded,
            available: r.available,
            percentage: r.percentage,
            grade: r.grade,
            date: r.date,
          })),
          top_mistakes: groupedMistakes,
        }),
      });
      if (!res.ok) throw new Error("Failed to generate progress summary PDF");
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setPdfPreview((prev) => ({ ...prev, url: objUrl, loading: false }));
    } catch (err: unknown) {
      closePdfPreview();
      toast.error(
        "Export Failed",
        err instanceof Error ? err.message : "Ensure Python backend is running."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
              onClick={onClose}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: "spring", duration: 0.32, bounce: 0.1 }}
              className="relative w-full max-w-4xl bg-surface rounded-4xl border border-border/80 shadow-2xl p-6 sm:p-7 z-10 max-h-[90vh] overflow-y-auto no-scrollbar space-y-6"
            >
              {/* Close */}
              <button
                type="button"
                onClick={onClose}
                className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground transition-all cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Header */}
              <div className="pr-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-secondary text-white font-black text-lg flex items-center justify-center shrink-0">
                    {studentName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-wider">
                        Student Intelligence
                      </span>
                      {(cohortName || data?.cohort_name) && (
                        <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                          {cohortName || data?.cohort_name}
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-foreground mt-0.5">
                      {studentName}
                      {(candidateNumber || data?.candidate_number) && (
                        <span className="ml-2 text-xs font-mono text-muted font-semibold">
                          #{candidateNumber || data?.candidate_number}
                        </span>
                      )}
                    </h2>
                  </div>
                </div>

                {reports.length > 0 && (
                  <button
                    type="button"
                    disabled={downloadingKey === "summary"}
                    onClick={handleDownloadSummaryPdf}
                    className="px-4 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-2 self-start sm:self-center shrink-0"
                  >
                    {downloadingKey === "summary" ? (
                      <CatLoader inline size="sm" text="Generating..." />
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                        <span>Download Progress PDF</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {loading ? (
                <div className="py-20 flex justify-center">
                  <CatLoader size="md" text={`Analyzing ${studentName}'s progress & mistakes...`} />
                </div>
              ) : reports.length === 0 ? (
                <div className="p-10 rounded-3xl bg-background border border-dashed border-border text-center">
                  <p className="text-sm font-extrabold text-foreground">No Graded Submissions Yet</p>
                  <p className="text-xs text-muted mt-1">
                    Once {studentName}&apos;s papers are graded in the Grading Queue, their progress charts, Mistake Bank profile, and downloadable Parent/Examiner PDFs will appear here.
                  </p>
                </div>
              ) : (
                <>
                  {/* KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                        Graded Tasks
                      </p>
                      <p className="text-xl font-black text-foreground mt-0.5">{reports.length}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">
                        Average Score
                      </p>
                      <p className="text-xl font-black text-primary mt-0.5">{data?.average_pct ?? 0}%</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                        Repeated Pitfalls
                      </p>
                      <p className="text-xl font-black text-rose-600 mt-0.5">{repeatedCount}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-background border border-border/80">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">
                        Trend
                      </p>
                      <p className="text-sm font-extrabold text-emerald-600 mt-1.5">
                        {data?.trend_label}
                      </p>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-4 rounded-3xl bg-background border border-border/80">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                        Score % &amp; Marks Lost Trajectory
                      </h3>
                      <EChart option={trajectoryOption} height={220} />
                    </div>

                    <div className="p-4 rounded-3xl bg-background border border-border/80">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                        Mistake Bank Breakdown
                      </h3>
                      {groupedMistakes.length === 0 ? (
                        <p className="text-xs text-muted py-16 text-center">Zero mistakes recorded!</p>
                      ) : (
                        <EChart option={mistakeBarOption} height={220} />
                      )}
                    </div>
                  </div>

                  {/* Top Mistakes & Golden Rules */}
                  {groupedMistakes.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                        Mistake Bank Focus Areas ({groupedMistakes.length})
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {groupedMistakes.slice(0, 4).map((gm) => (
                          <div
                            key={gm.label}
                            className="p-3.5 rounded-2xl bg-background border border-border/80 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-foreground">{gm.label}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  gm.repeated
                                    ? "bg-rose-500/15 text-rose-600"
                                    : "bg-primary/15 text-primary"
                                }`}
                              >
                                -{gm.marks_lost} pts ({gm.count}x)
                              </span>
                            </div>
                            <p className="text-[11px] text-muted leading-relaxed">{gm.golden_rule}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Graded Reports & Downloads (Parent PDF + Full Examiner PDF) */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                      Graded Assessments &amp; Report Downloads ({reports.length})
                    </h3>
                    <div className="rounded-3xl border border-border/80 overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-surface-hover/70 border-b border-border text-[10px] font-extrabold uppercase text-muted">
                            <tr>
                              <th className="py-3 px-4">Assessment</th>
                              <th className="py-3 px-3">Score</th>
                              <th className="py-3 px-3">Grade</th>
                              <th className="py-3 px-4 text-right">Reports (Parent &amp; Examiner)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {reports.map((r) => {
                              const parentBusy = downloadingKey === `parent_${r.id}`;
                              const markedBusy = downloadingKey === `marked_${r.id}`;

                              return (
                                <tr key={r.id} className="hover:bg-surface-hover/40">
                                  <td className="py-3 px-4">
                                    <p className="font-extrabold text-foreground">{r.title}</p>
                                    <p className="text-[10px] text-muted">
                                      {TYPE_LABELS[r.type] || r.type} · {r.date}
                                    </p>
                                  </td>
                                  <td className="py-3 px-3 font-extrabold text-foreground">
                                    {r.awarded}/{r.available}{" "}
                                    <span className="text-primary">({r.percentage})</span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <span className="px-2 py-0.5 rounded-full bg-secondary text-white text-[10px] font-extrabold">
                                      {r.grade}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() => setReviewRow(r)}
                                        className="px-3 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground cursor-pointer"
                                      >
                                        View
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!!downloadingKey}
                                        onClick={() => previewParentPdf(r)}
                                        className="px-3 py-1.5 rounded-full bg-primary hover:bg-primary/90 text-white text-[11px] font-extrabold cursor-pointer flex items-center gap-1"
                                        title="Preview 1-page Parent Summary PDF"
                                      >
                                        {parentBusy ? (
                                          <CatLoader inline size="sm" text="PDF..." />
                                        ) : (
                                          <span>Parent PDF</span>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!!downloadingKey}
                                        onClick={() => previewMarkedPaper(r)}
                                        className="px-3 py-1.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                                        title="Preview Annotated Marked Paper (Red Ink + Stamp)"
                                      >
                                        {markedBusy ? (
                                          <CatLoader inline size="sm" text="PDF..." />
                                        ) : (
                                          <span>Marked PDF</span>
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {reviewRow && (
        <ReportReviewModal
          isOpen={!!reviewRow}
          onClose={() => setReviewRow(null)}
          submissionId={reviewRow.id}
          studentName={studentName}
          candidateNumber={candidateNumber}
          assignmentTitle={reviewRow.title}
          totalAwarded={reviewRow.awarded}
          totalAvailable={reviewRow.available}
          percentage={reviewRow.percentage}
          grade={reviewRow.grade}
          teacherScoreOverride={reviewRow.teacherScoreOverride}
          teacherFeedback={reviewRow.teacherFeedback}
          reportData={reviewRow.reportData || null}
        />
      )}
      <PdfPreviewModal
        isOpen={pdfPreview.open}
        onClose={closePdfPreview}
        title={pdfPreview.title}
        subtitle={pdfPreview.subtitle}
        pdfUrl={pdfPreview.url}
        fileName={pdfPreview.fileName}
        isLoading={pdfPreview.loading}
      />
    </>
  );
}
