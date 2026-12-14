"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import * as XLSX from "xlsx";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { ReportReviewModal } from "@/components/grading/ReportReviewModal";
import { ReportsAnalyticsCharts } from "@/components/reports/ReportsAnalyticsCharts";
import { PdfPreviewModal } from "@/components/reports/PdfPreviewModal";
import { GradeBoundariesViewModal } from "@/components/modals/GradeBoundariesViewModal";
import { loadStampConfig, applyStampToPdfBytes } from "@/lib/stamper";
import { annotateMarkedPaperPdf } from "@/lib/marked-paper";
import { buildPdfFileName } from "@/lib/pdf-filename";

interface ReportItem {
  id: string;
  paper_id: string | null;
  assignment_id: string | null;
  student_name: string;
  candidate_number: string | null;
  total_marks_awarded: number;
  total_marks_available: number;
  percentage: string;
  grade: string;
  report_data: Record<string, any> | null;
  teacher_feedback: string | null;
  teacher_score_override: number | null;
  submission_status: string;
  created_at: string;
  assignment_title: string;
  assignment_type: string;
  assignment_code: string;
  subject_code: string;
  cohort_id: string;
  cohort_name: string | null;
}

export default function ReportsPage() {
  const { isTeacher, role } = useAuth();
  const isStudent = !isTeacher && role === "student";
  const isParent = !isTeacher && role === "parent";
  const isReadOnly = isStudent || isParent;
  const { activeCohortId } = useCohort();
  const { toast } = useToast();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedStudent, setSelectedStudent] = useState<string>("ALL");
  const [selectedAssignment, setSelectedAssignment] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<"all" | "pastpaper" | "classified" | "exam" | "quiz">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // View Modal
  const [viewTarget, setViewTarget] = useState<ReportItem | null>(null);
  const [boundariesTarget, setBoundariesTarget] = useState<ReportItem | null>(null);

  // PDF Preview Modal
  const [pdfPreview, setPdfPreview] = useState<{
    open: boolean;
    title: string;
    subtitle: string;
    url: string | null;
    fileName: string;
    loading: boolean;
  }>({
    open: false,
    title: "",
    subtitle: "",
    url: null,
    fileName: "report.pdf",
    loading: false,
  });

  const closePdfPreview = () => {
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return { open: false, title: "", subtitle: "", url: null, fileName: "report.pdf", loading: false };
    });
  };

  const fetchReports = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/reports?${params.toString()}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load reports");
      setReports(data.reports || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error loading reports");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const studentOptions: DropdownOption[] = useMemo(() => {
    const names = Array.from(new Set(reports.map((r) => r.student_name))).sort();
    return [
      { value: "ALL", label: `All Students (${names.length})` },
      ...names.map((n) => ({ value: n, label: n })),
    ];
  }, [reports]);

  const assignmentOptions: DropdownOption[] = useMemo(() => {
    const titles = Array.from(new Set(reports.map((r) => r.assignment_title))).sort();
    return [
      { value: "ALL", label: `All Exams & Tasks (${titles.length})` },
      ...titles.map((t) => ({ value: t, label: t })),
    ];
  }, [reports]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const matchesStudent = selectedStudent === "ALL" || r.student_name === selectedStudent;
      const matchesAssignment =
        selectedAssignment === "ALL" || r.assignment_title === selectedAssignment;
      const matchesType = typeFilter === "all" || r.assignment_type === typeFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        r.student_name.toLowerCase().includes(q) ||
        r.assignment_title.toLowerCase().includes(q) ||
        (r.candidate_number || "").toLowerCase().includes(q);
      return matchesStudent && matchesAssignment && matchesType && matchesSearch;
    });
  }, [reports, selectedStudent, selectedAssignment, typeFilter, searchQuery]);

  const stats = useMemo(() => {
    if (filteredReports.length === 0) {
      return { avgPct: 0, bestPct: 0, reviewedCount: 0 };
    }
    const pcts = filteredReports.map((r) => {
      const n = parseFloat(String(r.percentage).replace("%", ""));
      return Number.isFinite(n) ? n : 0;
    });
    const avgPct = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
    const bestPct = Math.round(Math.max(...pcts));
    const reviewedCount = filteredReports.filter((r) => r.submission_status === "REVIEWED").length;
    return { avgPct, bestPct, reviewedCount };
  }, [filteredReports]);

  const handleDownloadPdf = async (item: ReportItem, parentMode = false) => {
    const key = parentMode ? `parent_${item.id}` : item.id;
    const fileName = buildPdfFileName(
      item.student_name,
      item.assignment_title,
      parentMode ? "Parent_Report" : "Diagnostic_Report"
    );

    setDownloadingId(key);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: parentMode ? `Parent Summary PDF — ${item.student_name}` : `Full Diagnostic PDF — ${item.student_name}`,
        subtitle: `${item.assignment_title} · ${item.subject_code}`,
        url: null,
        fileName,
        loading: true,
      };
    });

    try {
      const endpoint = parentMode
        ? `/api/reports/${encodeURIComponent(item.id)}/parent-pdf`
        : `/api/reports/${encodeURIComponent(item.id)}/pdf`;
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(endpoint, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Failed to generate PDF" }));
        throw new Error(err.error || "Failed to generate PDF");
      }
      const rawBytes = new Uint8Array(await res.arrayBuffer());
      const stampConfig = loadStampConfig();
      const finalBytes = stampConfig.enabled
        ? await applyStampToPdfBytes(rawBytes, stampConfig, {
            marks:
              item.teacher_score_override !== null && item.teacher_score_override !== undefined
                ? item.teacher_score_override
                : item.total_marks_awarded,
            total: item.total_marks_available,
            grade: item.grade,
          })
        : rawBytes;
      const pdfBlob = new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" });
      const url = window.URL.createObjectURL(pdfBlob);

      setPdfPreview((prev) => ({
        ...prev,
        url,
        loading: false,
      }));
    } catch (err: unknown) {
      closePdfPreview();
      toast.error(
        "PDF Preview Failed",
        err instanceof Error ? err.message : "Make sure the Python backend is running."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleMarkedPaperPdf = async (item: ReportItem) => {
    const key = `marked_${item.id}`;
    const fileName = buildPdfFileName(
      item.student_name,
      item.assignment_title,
      "Marked_Paper"
    );

    setDownloadingId(key);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Marked Paper (Red Ink + Stamp) — ${item.student_name}`,
        subtitle: `${item.assignment_title} · ${item.subject_code}`,
        url: null,
        fileName,
        loading: true,
      };
    });

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/reports/source-file?id=${encodeURIComponent(item.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Original paper file not found" }));
        throw new Error(err.error || "Original paper file not found");
      }
      const sourceMime = res.headers.get("content-type") || "application/pdf";
      const sourceBytes = new Uint8Array(await res.arrayBuffer());
      const stampConfig = loadStampConfig();
      const score =
        item.teacher_score_override !== null && item.teacher_score_override !== undefined
          ? item.teacher_score_override
          : item.total_marks_awarded;

      const finalBytes = await annotateMarkedPaperPdf({
        sourceBytes,
        sourceMime,
        reportData: item.report_data,
        marks: score,
        total: item.total_marks_available,
        grade: item.grade,
        teacherFeedback: item.teacher_feedback,
        stampConfig,
      });

      const pdfBlob = new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" });
      const url = window.URL.createObjectURL(pdfBlob);
      setPdfPreview((prev) => ({
        ...prev,
        url,
        loading: false,
      }));
    } catch (err: unknown) {
      closePdfPreview();
      toast.error(
        "Marked Paper Unavailable",
        err instanceof Error ? err.message : "Could not annotate student paper."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportGradebook = () => {
    if (filteredReports.length === 0) return;
    const rows = filteredReports.map((r) => {
      const score =
        r.teacher_score_override !== null && r.teacher_score_override !== undefined
          ? r.teacher_score_override
          : r.total_marks_awarded;
      return {
        Student: r.student_name,
        "Candidate #": r.candidate_number || "—",
        Cohort: r.cohort_name || r.subject_code,
        Assignment: r.assignment_title,
        Type: r.assignment_type,
        "Marks Awarded": score,
        "Total Marks": r.total_marks_available,
        Percentage: r.percentage,
        Grade: r.grade,
        Status: r.submission_status,
        "Teacher Feedback": r.teacher_feedback || "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Gradebook");
    XLSX.writeFile(wb, `MarkWise_Gradebook_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success("Gradebook Exported", `Exported ${rows.length} graded record(s) to Excel.`);
  };

  const [isBulkApproving, setIsBulkApproving] = useState(false);

  const unreviewedIds = useMemo(
    () => filteredReports.filter((r) => r.submission_status !== "REVIEWED").map((r) => r.id),
    [filteredReports]
  );

  const [approvingId, setApprovingId] = useState<string | null>(null);

  const handleSingleApprove = async (id: string) => {
    setApprovingId(id);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/reports", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ action: "bulk_approve", ids: [id] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Approve failed");
      toast.success("Approved", "Report marked as Reviewed.");
      fetchReports();
    } catch (err: unknown) {
      toast.error("Approve Failed", err instanceof Error ? err.message : "Could not approve report.");
    } finally {
      setApprovingId(null);
    }
  };

  const handleBulkApprove = async () => {
    if (unreviewedIds.length === 0) return;
    setIsBulkApproving(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/reports", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ action: "bulk_approve", ids: unreviewedIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk approve failed");
      toast.success("All Approved", `Marked ${data.updated_count || unreviewedIds.length} report(s) as Reviewed.`);
      fetchReports();
    } catch (err: unknown) {
      toast.error("Bulk Approve Failed", err instanceof Error ? err.message : "Could not approve reports.");
    } finally {
      setIsBulkApproving(false);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Diagnostic Archive
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isParent ? "Child's Reports & PDF Cards" : isStudent ? "My Reports & PDF Cards" : "Reports & PDF Cards"}
          </h1>
          <p className="text-sm text-muted mt-1">
            {isParent
              ? "View your child's graded diagnostic reports and download Parent or Full PDF report cards."
              : isStudent
              ? "View your graded diagnostic reports and download your PDF report cards."
              : "Every AI-graded submission is automatically saved here. Filter by student or task type and download styled PDF report cards."}
          </p>
        </div>

        {!isReadOnly && filteredReports.length > 0 && (
          <div className="flex items-center gap-2.5 flex-wrap shrink-0 self-start md:self-center">
            {unreviewedIds.length > 0 && (
              <button
                type="button"
                disabled={isBulkApproving}
                onClick={handleBulkApprove}
                className="px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>
                  {isBulkApproving ? "Approving..." : `Approve All (${unreviewedIds.length})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportGradebook}
              className="px-5 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-2"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>Export Gradebook (.xlsx)</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      {reports.length > 0 && (
        <div className={`grid grid-cols-2 ${isReadOnly ? "lg:grid-cols-3" : "lg:grid-cols-4"} gap-4`}>
          <div className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
              Saved Reports
            </p>
            <p className="text-2xl font-black text-foreground mt-1">{filteredReports.length}</p>
          </div>
          <div className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
              Average Score
            </p>
            <p className="text-2xl font-black text-primary mt-1">{stats.avgPct}%</p>
          </div>
          <div className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
              Highest Score
            </p>
            <p className="text-2xl font-black text-emerald-600 mt-1">{stats.bestPct}%</p>
          </div>
          {!isReadOnly && (
            <div className="p-4 rounded-3xl bg-surface border border-border/80 shadow-2xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                Teacher Reviewed
              </p>
              <p className="text-2xl font-black text-foreground mt-1">{stats.reviewedCount}</p>
            </div>
          )}
        </div>
      )}

      {/* Analytics & Diagnostic Charts */}
      {filteredReports.length > 0 && (
        <ReportsAnalyticsCharts
          reports={filteredReports}
          isStudent={isReadOnly}
          selectedAssignmentTitle={selectedAssignment === "ALL" ? null : selectedAssignment}
        />
      )}

      {/* Student Filter, Assignment Selector, Search & Type Tabs */}
      {reports.length > 0 && (
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            {/* Student Dropdown Filter (Teacher Only) */}
            {!isStudent && (
              <div className="w-full sm:w-44 shrink-0">
                <RoundedDropdown
                  options={studentOptions}
                  value={selectedStudent}
                  onChange={setSelectedStudent}
                  className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:bg-surface [&>button]:text-xs [&>button]:font-semibold"
                />
              </div>
            )}

            {/* Assignment / Paper Selector */}
            <div className="w-full sm:w-52 shrink-0">
              <RoundedDropdown
                options={assignmentOptions}
                value={selectedAssignment}
                onChange={setSelectedAssignment}
                className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:bg-surface [&>button]:text-xs [&>button]:font-semibold"
              />
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[180px]">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                type="text"
                placeholder="Search assignment, student, or #..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden transition-all shadow-2xs"
              />
            </div>
          </div>

          {/* Type Tabs */}
          <div className="inline-flex items-center h-10 bg-surface border border-border rounded-full p-1 gap-1 shadow-2xs shrink-0 overflow-x-auto no-scrollbar">
            {(
              [
                { id: "all", label: "All" },
                { id: "pastpaper", label: "Past Papers" },
                { id: "classified", label: "Classified" },
                { id: "exam", label: "Mock Exams" },
                { id: "quiz", label: "Quizzes" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  typeFilter === tab.id
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reports Table */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading diagnostic reports..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            type="button"
            onClick={fetchReports}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : reports.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <h3 className="text-lg font-extrabold text-foreground">No Graded Reports Yet</h3>
          <p className="text-xs text-muted max-w-sm mt-1.5">
            Once you grade student submissions in the Grading Queue, their diagnostic reports and downloadable PDFs will appear here automatically.
          </p>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-bold text-muted">No reports match your selected student or filter.</p>
        </div>
      ) : (
        <div className="bg-surface rounded-3xl border border-border/80 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border/80 bg-surface-hover/50 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  <th className="py-3.5 px-5">Student</th>
                  <th className="py-3.5 px-4">Assignment</th>
                  <th className="py-3.5 px-4">Score</th>
                  <th className="py-3.5 px-4">Grade</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Reports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredReports.map((item) => {
                  const effectiveScore =
                    item.teacher_score_override !== null && item.teacher_score_override !== undefined
                      ? item.teacher_score_override
                      : item.total_marks_awarded;
                  const isDownloading = downloadingId === item.id;
                  const isParentDownloading = downloadingId === `parent_${item.id}`;

                  return (
                    <tr key={item.id} className="hover:bg-surface-hover/30 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-extrabold text-foreground">{item.student_name}</p>
                        {item.candidate_number && (
                          <p className="text-[10px] font-mono text-muted">#{item.candidate_number}</p>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-bold text-foreground line-clamp-1">{item.assignment_title}</p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                            {item.cohort_name || item.subject_code}
                          </span>
                          <span className="text-[10px] font-semibold text-muted capitalize">
                            {item.assignment_type}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-extrabold text-foreground">
                          {effectiveScore} / {item.total_marks_available}
                        </span>
                        <span className="ml-1.5 text-[11px] font-bold text-primary">
                          ({item.percentage})
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-secondary text-white text-[11px] font-extrabold">
                          {item.grade}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            item.submission_status === "REVIEWED"
                              ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : "bg-primary/15 text-primary"
                          }`}
                        >
                          {item.submission_status === "REVIEWED" ? "Reviewed" : "AI Graded"}
                        </span>
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!isReadOnly && item.submission_status !== "REVIEWED" && (
                            <button
                              type="button"
                              disabled={approvingId === item.id || isBulkApproving}
                              onClick={() => handleSingleApprove(item.id)}
                              className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-extrabold shadow-xs transition-all cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title="Fast approve this student's report"
                            >
                              {approvingId === item.id ? "..." : "✓ Approve"}
                            </button>
                          )}
                          {item.paper_id && (
                            <button
                              type="button"
                              onClick={() => setBoundariesTarget(item)}
                              className="h-8 px-3.5 rounded-full bg-white hover:bg-[#ff8c12]/10 border border-border hover:border-[#ff8c12]/40 text-[11px] font-bold text-foreground transition-all cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title="View official grade boundaries for this paper"
                            >
                              <svg className="w-3.5 h-3.5 text-[#ff8c12]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="8" r="6" />
                                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                              </svg>
                              Boundaries
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewTarget(item)}
                            className="h-8 px-3.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground transition-all cursor-pointer inline-flex items-center whitespace-nowrap shrink-0"
                          >
                            View Report
                          </button>
                          {!isStudent && (
                            <button
                              type="button"
                              disabled={!!downloadingId}
                              onClick={() => handleDownloadPdf(item, true)}
                              className="h-8 px-3.5 rounded-full bg-primary hover:bg-primary/90 text-white text-[11px] font-extrabold shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                              title="Simple 1-page Parent Summary PDF"
                            >
                              {isParentDownloading ? (
                                <CatLoader inline size="sm" text="PDF..." />
                              ) : (
                                <span>Parent PDF</span>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!!downloadingId}
                            onClick={() => handleMarkedPaperPdf(item)}
                            className="h-8 px-3.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-700 text-[11px] font-bold shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            title="Student's original paper annotated with red-ink marks & your stamp"
                          >
                            {downloadingId === `marked_${item.id}` ? (
                              <CatLoader inline size="sm" text="PDF..." />
                            ) : (
                              <span>Marked PDF</span>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!!downloadingId}
                            onClick={() => handleDownloadPdf(item, false)}
                            className="h-8 px-3.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            {isDownloading ? (
                              <CatLoader inline size="sm" text="PDF..." />
                            ) : (
                              <>
                                <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                </svg>
                                <span>Full PDF</span>
                              </>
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
      )}

      {/* Diagnostic Report Modal */}
      {viewTarget && (
        <ReportReviewModal
          isOpen={!!viewTarget}
          onClose={() => setViewTarget(null)}
          onSaved={fetchReports}
          submissionId={viewTarget.id}
          studentName={viewTarget.student_name}
          candidateNumber={viewTarget.candidate_number}
          assignmentTitle={viewTarget.assignment_title}
          totalAwarded={
            viewTarget.teacher_score_override !== null && viewTarget.teacher_score_override !== undefined
              ? viewTarget.teacher_score_override
              : viewTarget.total_marks_awarded
          }
          totalAvailable={viewTarget.total_marks_available}
          percentage={viewTarget.percentage}
          grade={viewTarget.grade}
          teacherScoreOverride={viewTarget.teacher_score_override}
          teacherFeedback={viewTarget.teacher_feedback}
          reportData={viewTarget.report_data}
        />
      )}

      {/* In-App PDF Viewer & Download Modal */}
      <PdfPreviewModal
        isOpen={pdfPreview.open}
        onClose={closePdfPreview}
        title={pdfPreview.title}
        subtitle={pdfPreview.subtitle}
        pdfUrl={pdfPreview.url}
        fileName={pdfPreview.fileName}
        isLoading={pdfPreview.loading}
      />

      <GradeBoundariesViewModal
        open={!!boundariesTarget}
        paperId={boundariesTarget?.paper_id || null}
        title={boundariesTarget?.assignment_title || boundariesTarget?.paper_id || undefined}
        studentScore={
          boundariesTarget
            ? boundariesTarget.teacher_score_override ?? boundariesTarget.total_marks_awarded
            : null
        }
        studentGrade={boundariesTarget?.grade || null}
        onClose={() => setBoundariesTarget(null)}
      />
    </div>
  );
}
