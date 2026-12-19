"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { useGrading } from "@/lib/context/GradingContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { ReportReviewModal } from "@/components/grading/ReportReviewModal";
import { PdfPreviewModal } from "@/components/reports/PdfPreviewModal";
import { WorkedSolutionsModal } from "@/components/reports/WorkedSolutionsModal";
import { GradeBoundariesViewModal } from "@/components/modals/GradeBoundariesViewModal";
import type { GradeBoundaries } from "@/lib/grade-boundaries";
import { loadStampConfig } from "@/lib/stamper";
import { annotateMarkedPaperPdf } from "@/lib/marked-paper";
import { buildPdfFileName } from "@/lib/pdf-filename";
import { MarkbookExportMenu } from "@/components/grading/MarkbookExportMenu";
import { QuestionHeatmapStrip } from "@/components/grading/QuestionHeatmapStrip";
import { CrossClassQuestionModal } from "@/components/grading/CrossClassQuestionModal";
import { SubmissionBadges } from "@/components/grading/SubmissionBadges";
import {
  computeNearMissInfo,
  detectCopyPatterns,
  needsAttentionReview,
} from "@/lib/grading-insights";

interface SavedPaper {
  id: string;
  subject_code: string;
  subject_title?: string;
  paper_title?: string;
  paper_number?: number | string;
  session: string;
  year: number;
  total_marks: number;
  status?: string;
  grade_boundaries?: GradeBoundaries | null;
}

interface CachedQuestionEntry {
  subject_code: string;
  paper_title: string;
  session: string;
  question_number: number;
  chapter_title?: string;
}

interface QueueItem {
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
  file_path: string | null;
  submission_status: string;
  is_late: boolean;
  created_at: string;
  assignment_title: string;
  assignment_type: string;
  assignment_code: string;
  assignment_paper_id: string | null;
  assignment_question_map: CachedQuestionEntry[] | null;
  subject_code: string;
  cohort_id: string;
  cohort_name: string | null;
}

interface AssignmentGroup {
  assignmentId: string;
  title: string;
  type: string;
  code: string;
  subjectCode: string;
  cohortName: string;
  mappedPaperId: string | null;
  questionMap: CachedQuestionEntry[] | null;
  items: QueueItem[];
}

export default function GradingQueuePage() {
  const { activeCohortId, activeCohort } = useCohort();
  const { toast } = useToast();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [savedPapers, setSavedPapers] = useState<SavedPaper[]>([]);
  const [engineConnected, setEngineConnected] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "GRADED" | "REVIEWED" | "NEEDS_REVIEW">("ALL");
  const [taskTypeFilter, setTaskTypeFilter] = useState<string>("ALL");
  const [studentFilter, setStudentFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [crossClassTarget, setCrossClassTarget] = useState<{
    group: AssignmentGroup;
    qNum: number;
  } | null>(null);

  // Active grading states (global context persists across dashboard navigation)
  const {
    gradingRowId,
    gradingAssignmentId,
    startSingleGrading,
    startBatchGrading,
  } = useGrading();
  const [savingMappingId, setSavingMappingId] = useState<string | null>(null);

  // Report Review Modal
  const [reviewTarget, setReviewTarget] = useState<{
    submissionId?: string | null;
    studentName: string;
    candidateNumber?: string | null;
    assignmentTitle?: string;
    totalAwarded: number;
    totalAvailable: number;
    percentage: string;
    grade: string;
    teacherScoreOverride?: number | null;
    teacherFeedback?: string | null;
    reportData: Record<string, any> | null;
  } | null>(null);

  // Teacher Verification / Lamp Notes Modal
  const [teacherNotesTarget, setTeacherNotesTarget] = useState<{
    item: QueueItem;
    assignmentTitle: string;
    notes: string[];
    needsReview: boolean;
  } | null>(null);

  // Worked Solutions Gallery Modal
  const [solutionsTarget, setSolutionsTarget] = useState<{
    paperId: string;
    title: string;
  } | null>(null);

  // Official Grade Boundaries Viewer Modal
  const [boundariesTarget, setBoundariesTarget] = useState<{
    paperId: string;
    title: string;
    initialBoundaries?: GradeBoundaries | null;
  } | null>(null);

  // Quick Approve (reuses PATCH /api/reports bulk_approve)
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [gradeMenu, setGradeMenu] = useState<{
    id: string;
    top?: number;
    bottom?: number;
    right: number;
    mode: "row" | "batch";
    item?: QueueItem;
    group: AssignmentGroup;
  } | null>(null);
  const [submittingBatchId, setSubmittingBatchId] = useState<string | null>(null);
  const [syncingBatchId, setSyncingBatchId] = useState<string | null>(null);
  const [cancellingBatchId, setCancellingBatchId] = useState<string | null>(null);
  const gradeMenuRef = useRef<HTMLDivElement | null>(null);

  const openGradeMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    opts: { id: string; mode: "row" | "batch"; item?: QueueItem; group: AssignmentGroup }
  ) => {
    if (gradeMenu?.id === opts.id) {
      setGradeMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const estimatedHeight = 148;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove >= spaceBelow;
    const right = Math.max(16, window.innerWidth - rect.right);

    setGradeMenu({
      id: opts.id,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + 8 }
        : { top: Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - estimatedHeight - 12)) }),
      right,
      mode: opts.mode,
      item: opts.item,
      group: opts.group,
    });
  };

  useEffect(() => {
    if (!gradeMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (gradeMenuRef.current && !gradeMenuRef.current.contains(e.target as Node)) {
        setGradeMenu(null);
      }
    };
    const onScroll = () => setGradeMenu(null);
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [gradeMenu]);
  const [approvingGroupId, setApprovingGroupId] = useState<string | null>(null);

  const handleApproveSubmissions = async (ids: string[], mode: "single" | "group", key: string) => {
    if (ids.length === 0) return;
    if (mode === "single") setApprovingId(key);
    else setApprovingGroupId(key);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/reports", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ action: "bulk_approve", ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Approve failed");
      toast.success(
        mode === "single" ? "Approved" : "All Approved",
        mode === "single"
          ? "Report marked as Reviewed."
          : `Marked ${data.updated_count || ids.length} report(s) as Reviewed.`
      );
      fetchQueue();
    } catch (err: unknown) {
      toast.error("Approve Failed", err instanceof Error ? err.message : "Could not approve report(s).");
    } finally {
      if (mode === "single") setApprovingId(null);
      else setApprovingGroupId(null);
    }
  };

  // Marked PDF Preview Modal
  const [downloadingMarkedId, setDownloadingMarkedId] = useState<string | null>(null);
  const pdfPreviewAbortRef = useRef<AbortController | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{
    open: boolean;
    title: string;
    subtitle?: string;
    url: string | null;
    fileName: string;
    loading: boolean;
  }>({ open: false, title: "", url: null, fileName: "", loading: false });

  const closePdfPreview = () => {
    pdfPreviewAbortRef.current?.abort();
    pdfPreviewAbortRef.current = null;
    setDownloadingMarkedId(null);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return { open: false, title: "", url: null, fileName: "", loading: false };
    });
  };

  const handleMarkedPaperPdf = async (item: QueueItem, groupTitle: string) => {
    pdfPreviewAbortRef.current?.abort();
    const controller = new AbortController();
    pdfPreviewAbortRef.current = controller;

    const fileName = buildPdfFileName(
      item.student_name,
      item.assignment_title || groupTitle,
      "Marked_Paper"
    );

    setDownloadingMarkedId(item.id);
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Marked Paper (Red Ink + Stamp) — ${item.student_name}`,
        subtitle: groupTitle,
        url: null,
        fileName,
        loading: true,
      };
    });

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/reports/source-file?id=${encodeURIComponent(item.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Original paper file not found" }));
        throw new Error(err.error || "Original paper file not found");
      }
      const sourceMime = res.headers.get("content-type") || "application/pdf";
      const sourceBytes = new Uint8Array(await res.arrayBuffer());
      if (controller.signal.aborted) return;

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
        paperId: item.assignment_paper_id || item.paper_id,
        studentName: item.student_name,
        candidateNumber: item.candidate_number,
        assignmentTitle: item.assignment_title,
        subjectCode: item.subject_code,
      });
      if (controller.signal.aborted) return;

      const pdfBlob = new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" });
      const url = window.URL.createObjectURL(pdfBlob);
      setPdfPreview((prev) => ({
        ...prev,
        url,
        loading: false,
      }));
    } catch (err: unknown) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        return;
      }
      closePdfPreview();
      toast.error(
        "Marked Paper Unavailable",
        err instanceof Error ? err.message : "Could not annotate student paper."
      );
    } finally {
      if (pdfPreviewAbortRef.current === controller) {
        pdfPreviewAbortRef.current = null;
        setDownloadingMarkedId(null);
      }
    }
  };

  const handleViewSourcePdf = async (item: QueueItem, groupTitle: string) => {
    pdfPreviewAbortRef.current?.abort();
    const controller = new AbortController();
    pdfPreviewAbortRef.current = controller;

    const fileName = buildPdfFileName(
      item.student_name,
      item.assignment_title || groupTitle,
      "Submitted_Paper"
    );
    setPdfPreview((prev) => {
      if (prev.url) window.URL.revokeObjectURL(prev.url);
      return {
        open: true,
        title: `Submitted Paper — ${item.student_name}`,
        subtitle: groupTitle,
        url: null,
        fileName,
        loading: true,
      };
    });
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/reports/source-file?id=${encodeURIComponent(item.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Submitted file not found" }));
        throw new Error(err.error || "Submitted file not found");
      }
      const blob = await res.blob();
      if (controller.signal.aborted) return;
      const url = window.URL.createObjectURL(blob);
      setPdfPreview((prev) => ({ ...prev, url, loading: false }));
    } catch (err: unknown) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        return;
      }
      closePdfPreview();
      toast.error(
        "Submission Unavailable",
        err instanceof Error ? err.message : "Could not load submitted PDF."
      );
    } finally {
      if (pdfPreviewAbortRef.current === controller) {
        pdfPreviewAbortRef.current = null;
      }
    }
  };

  const fetchPapers = useCallback(async () => {
    try {
      const res = await fetch("/api/grading/papers");
      const data = await res.json();
      setEngineConnected(Boolean(data.connected));
      setSavedPapers(data.papers || []);
    } catch {
      setEngineConnected(false);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);
      const res = await fetch(`/api/grading/queue?${params.toString()}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load grading queue");

      setQueue(data.submissions || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error loading queue");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchPapers();
    fetchQueue();
  }, [fetchPapers, fetchQueue]);

  // Auto-poll any DEFERRED_GRADING rows every 20s so they flip to AI Graded automatically
  useEffect(() => {
    const deferredRows = queue.filter((item) => item.submission_status === "DEFERRED_GRADING");
    if (deferredRows.length === 0) return;

    const timer = setInterval(async () => {
      let anyUpdated = false;
      for (const row of deferredRows) {
        try {
          const res = await fetch("/api/grading/batch-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ submission_id: row.id }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.status === "completed" || data?.status === "failed" || data?.status === "cancelled") {
              anyUpdated = true;
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }
      if (anyUpdated) {
        await fetchQueue();
      }
    }, 20000);

    return () => clearInterval(timer);
  }, [queue, fetchQueue]);

  const paperOptions: DropdownOption[] = useMemo(
    () =>
      savedPapers.map((p: any) => {
        const code = p.unit_code || p.subject_code;
        const unitOrPaper = p.unit_label || `Paper ${p.paper_number || 1}`;
        const varStr = p.variant ? ` · Variant ${p.variant}` : "";
        return {
          value: p.id,
          label:
            p.paper_title ||
            `${code} ${p.session} ${p.year} (${unitOrPaper}${varStr})`,
        };
      }),
    [savedPapers]
  );

  const taskTypeOptions: DropdownOption[] = useMemo(() => {
    const labelMap: Record<string, string> = {
      pastpaper: "Past Paper",
      classified: "Classified",
      quiz: "Quiz",
      mock: "Mock",
      homework: "Homework",
    };
    const types = Array.from(
      new Set(queue.map((i) => (i.assignment_type || "").toLowerCase()).filter(Boolean))
    ).sort();
    return [
      { value: "ALL", label: "All Tasks" },
      ...types.map((t) => ({
        value: t,
        label: labelMap[t] || t.charAt(0).toUpperCase() + t.slice(1),
      })),
    ];
  }, [queue]);

  const studentOptions: DropdownOption[] = useMemo(() => {
    const names = Array.from(
      new Set(queue.map((i) => i.student_name.trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "ALL", label: "All Students" },
      ...names.map((name) => ({ value: name, label: name })),
    ];
  }, [queue]);

  const boundariesByPaperId = useMemo(() => {
    const map = new Map<string, GradeBoundaries | null>();
    for (const p of savedPapers) {
      map.set(p.id, p.grade_boundaries ?? null);
    }
    return map;
  }, [savedPapers]);

  // Filter queue items first
  const filteredQueue = useMemo(() => {
    return queue.filter((item) => {
      const matchesSearch =
        item.student_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.assignment_title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.candidate_number || "").toLowerCase().includes(searchQuery.toLowerCase());

      const itemBounds = item.paper_id ? boundariesByPaperId.get(item.paper_id) ?? null : null;
      const matchesStatus =
        statusFilter === "ALL"
          ? true
          : statusFilter === "PENDING"
          ? item.submission_status === "PENDING_GRADING"
          : statusFilter === "GRADED"
          ? item.submission_status === "AI_GRADED" || item.submission_status === "GRADED"
          : statusFilter === "NEEDS_REVIEW"
          ? needsAttentionReview(item, itemBounds, activeCohort?.grading_scale)
          : item.submission_status === "REVIEWED";

      const matchesTaskType =
        taskTypeFilter === "ALL"
          ? true
          : (item.assignment_type || "").toLowerCase() === taskTypeFilter;

      const matchesStudent =
        studentFilter === "ALL" ? true : item.student_name.trim() === studentFilter;

      return matchesSearch && matchesStatus && matchesTaskType && matchesStudent;
    });
  }, [queue, searchQuery, statusFilter, taskTypeFilter, studentFilter, boundariesByPaperId, activeCohort?.grading_scale]);

  // Group filtered items by Assignment
  const assignmentGroups: AssignmentGroup[] = useMemo(() => {
    const map = new Map<string, AssignmentGroup>();
    for (const item of filteredQueue) {
      const key = item.assignment_id || "unassigned";
      if (!map.has(key)) {
        map.set(key, {
          assignmentId: key,
          title: item.assignment_title,
          type: item.assignment_type || "classified",
          code: item.assignment_code,
          subjectCode: item.subject_code,
          cohortName: item.cohort_name || item.subject_code,
          mappedPaperId: item.assignment_paper_id,
          questionMap: Array.isArray(item.assignment_question_map)
            ? item.assignment_question_map
            : null,
          items: [],
        });
      }
      map.get(key)!.items.push(item);
    }
    return Array.from(map.values());
  }, [filteredQueue]);

  const handleMapPastPaper = async (assignmentId: string, paperId: string) => {
    setSavingMappingId(assignmentId);
    try {
      const res = await fetch(`/api/grading/assignment/${encodeURIComponent(assignmentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paper_id: paperId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save paper mapping");

      const chosen = savedPapers.find((p) => p.id === paperId);
      toast.success(
        "Past Paper Mapped",
        `Linked to ${chosen?.paper_title || paperId}`
      );
      await fetchQueue();
    } catch (err: unknown) {
      toast.error(
        "Mapping Failed",
        err instanceof Error ? err.message : "Could not map past paper."
      );
    } finally {
      setSavingMappingId(null);
    }
  };


  const handleGradeAllPending = async (group: AssignmentGroup) => {
    if (group.type === "pastpaper" && !group.mappedPaperId) {
      toast.error("Map Past Paper First", "Select a saved past paper for this assignment above.");
      return;
    }

    const pendingCountInGroup = group.items.filter(
      (i) => i.submission_status === "PENDING_GRADING"
    ).length;
    const chosenPaper = savedPapers.find((p) => p.id === group.mappedPaperId);
    await startBatchGrading({
      assignmentId: group.assignmentId,
      assignmentTitle: group.title,
      assignmentType: group.type,
      hasQuestionCache: Boolean(group.questionMap && group.questionMap.length > 0),
      totalPending: pendingCountInGroup,
      paperTitle: chosenPaper?.paper_title || group.title,
      onComplete: fetchQueue,
    });
  };

  const handleGradeRow = async (item: QueueItem, group: AssignmentGroup) => {
    if (group.type === "pastpaper" && !group.mappedPaperId) {
      toast.error("Map Past Paper First", "Select a saved past paper for this assignment above.");
      return;
    }

    const chosenPaper = savedPapers.find((p) => p.id === group.mappedPaperId);
    await startSingleGrading({
      submissionId: item.id,
      studentName: item.student_name,
      assignmentId: group.assignmentId,
      assignmentTitle: group.title,
      assignmentType: group.type,
      hasQuestionCache: Boolean(group.questionMap && group.questionMap.length > 0),
      paperTitle: chosenPaper?.paper_title || group.title,
      onComplete: fetchQueue,
    });
  };

  const handleBatchSubmit = async (opts: {
    submissionId?: string;
    assignmentId?: string;
    paperTitle: string;
    group: AssignmentGroup;
  }) => {
    if (opts.group.type === "pastpaper" && !opts.group.mappedPaperId) {
      setGradeMenu(null);
      toast.error("Map Past Paper First", "Select a saved past paper for this assignment above.");
      return;
    }
    if (opts.group.type !== "pastpaper") {
      setGradeMenu(null);
      toast.error("Past Papers Only", "Overnight batch grading is only available for Past Paper assignments.");
      return;
    }
    const key = opts.submissionId || `batch:${opts.assignmentId}`;
    setSubmittingBatchId(key);
    setGradeMenu(null);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("markwise_token") : null;
      const res = await fetch("/api/grading/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          submission_id: opts.submissionId,
          assignment_id: opts.assignmentId,
          paper_title: opts.paperTitle,
          is_batch: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Batch Submission Failed", data?.error || "Could not submit batch grading.");
        return;
      }
      toast.success(
        "Submitted for Batch Grading",
        data?.message || "Your graded report will be ready within 24 hours."
      );
      await fetchQueue();
    } catch {
      toast.error("Batch Submission Failed", "Network error while submitting batch grading.");
    } finally {
      setSubmittingBatchId(null);
    }
  };

  const handleCheckBatchStatus = async (submissionId: string) => {
    setSyncingBatchId(submissionId);
    try {
      const res = await fetch("/api/grading/batch-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submission_id: submissionId }),
      });
      const data = await res.json();
      if (!res.ok || data?.status === "unavailable") {
        toast.error("Status Check Failed", data?.error || "Could not check batch status right now.");
      } else if (data?.status === "completed") {
        toast.success("Batch Grading Complete", "Marked paper and score report are now ready.");
        await fetchQueue();
      } else if (data?.status === "failed") {
        toast.error("Batch Grading Failed", data?.error || "Please re-submit or use Grade Now.");
        await fetchQueue();
      } else if (data?.status === "cancelled") {
        toast.info("Batch Cancelled", "Paper returned to Pending status.");
        await fetchQueue();
      } else if (data?.status === "deferred") {
        const doneQs = Number(data?.completed_questions || 0);
        toast.info(
          "Auto-Resuming In Background",
          doneQs > 0
            ? `${doneQs} question(s) saved — waiting for AI model recovery to finish remaining.`
            : "Waiting for AI model recovery — will resume automatically."
        );
      } else {
        toast.info("Still In Overnight Queue", "Your graded report will be ready within 24 hours.");
      }
    } catch {
      toast.error("Status Check Failed", "Could not check batch status right now.");
    } finally {
      setSyncingBatchId(null);
    }
  };

  const handleCancelBatch = async (submissionId: string) => {
    setCancellingBatchId(submissionId);
    try {
      const res = await fetch("/api/grading/batch-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submission_id: submissionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Cancel Failed", data?.error || "Could not cancel batch grading.");
        return;
      }
      toast.info("Batch Cancelled", "Paper returned to Pending status.");
      await fetchQueue();
    } catch {
      toast.error("Cancel Failed", "Network error while cancelling batch.");
    } finally {
      setCancellingBatchId(null);
    }
  };

  const pendingCount = queue.filter((i) => i.submission_status === "PENDING_GRADING").length;
  const gradedCount = queue.filter(
    (i) => i.submission_status === "AI_GRADED" || i.submission_status === "GRADED"
  ).length;
  const reviewedCount = queue.filter((i) => i.submission_status === "REVIEWED").length;
  const needsReviewCount = queue.filter((i) =>
    needsAttentionReview(
      i,
      i.paper_id ? boundariesByPaperId.get(i.paper_id) ?? null : null,
      activeCohort?.grading_scale
    )
  ).length;

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              AI Correction Studio
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Grading Queue
          </h1>
          <p className="text-sm text-muted mt-1">
            Map past papers once per assignment, or let the engine detect &amp; cache question origins from the first submission for classified, quiz, and mock tasks.
          </p>
        </div>
      </div>

      {/* Search, Task/Student Filters & Status Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative max-w-xs w-full sm:w-64">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search student, candidate #, or assignment..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden transition-all shadow-2xs"
            />
          </div>

          <div className="w-40">
            <RoundedDropdown
              value={taskTypeFilter}
              onChange={setTaskTypeFilter}
              options={taskTypeOptions}
              placeholder="All Tasks"
              buttonClassName="h-10 !py-0 !rounded-full !bg-surface !text-xs !shadow-2xs"
            />
          </div>

          <div className="w-48">
            <RoundedDropdown
              value={studentFilter}
              onChange={setStudentFilter}
              options={studentOptions}
              placeholder="All Students"
              buttonClassName="h-10 !py-0 !rounded-full !bg-surface !text-xs !shadow-2xs"
            />
          </div>
        </div>

        <div className="flex items-center h-10 bg-surface border border-border rounded-full p-1 gap-1 shadow-2xs overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === "ALL" ? "bg-secondary text-white" : "text-muted hover:text-foreground"
            }`}
          >
            All ({queue.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("PENDING")}
            className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === "PENDING" ? "bg-amber-600 text-white" : "text-muted hover:text-foreground"
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("GRADED")}
            className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === "GRADED" ? "bg-primary text-white" : "text-muted hover:text-foreground"
            }`}
          >
            AI Graded ({gradedCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("REVIEWED")}
            className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === "REVIEWED" ? "bg-emerald-600 text-white" : "text-muted hover:text-foreground"
            }`}
          >
            Reviewed ({reviewedCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("NEEDS_REVIEW")}
            className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === "NEEDS_REVIEW" ? "bg-rose-600 text-white" : "text-muted hover:text-foreground"
            }`}
          >
            Needs Review ({needsReviewCount})
          </button>
        </div>
      </div>

      {/* Grouped Assignment Queue */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading grading queue..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            type="button"
            onClick={fetchQueue}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : assignmentGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <h3 className="text-lg font-extrabold text-foreground">Grading Queue is Empty</h3>
          <p className="text-xs text-muted max-w-sm mt-1.5">
            Student submissions will appear here grouped by assignment as soon as students upload via your dropzone links.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {assignmentGroups.map((group) => {
            const isPastPaper = group.type === "pastpaper";
            const pendingInGroup = group.items.filter(
              (i) => i.submission_status === "PENDING_GRADING"
            ).length;
            const isBatchGrading = gradingAssignmentId === group.assignmentId;
            const isSavingMap = savingMappingId === group.assignmentId;
            const copyPatterns = detectCopyPatterns(group.items);

            return (
              <div
                key={group.assignmentId}
                className="bg-surface rounded-3xl border border-border/80 shadow-2xs overflow-visible"
              >
                {/* Assignment Calibration Header */}
                <div className="p-5 border-b border-border/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-surface-hover/40 rounded-t-3xl">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold uppercase tracking-wide">
                        {group.cohortName}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          group.type === "pastpaper"
                            ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                            : group.type === "exam"
                            ? "bg-primary/15 text-primary"
                            : group.type === "quiz"
                            ? "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                            : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {group.type === "pastpaper"
                          ? "Past Paper"
                          : group.type === "exam"
                          ? "Mock Exam"
                          : group.type === "quiz"
                          ? "Quiz"
                          : "Classified HW"}
                      </span>
                      <span className="text-[11px] font-mono text-muted">{group.code}</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                      {group.title}
                    </h2>
                  </div>

                  {/* Mapping / Caching Control + Batch Grade */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    {isPastPaper ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        {!group.mappedPaperId && (
                          <div className="min-w-[260px]">
                            {paperOptions.length > 0 ? (
                              <RoundedDropdown
                                options={paperOptions}
                                value={group.mappedPaperId || ""}
                                placeholder="Map saved past paper..."
                                onChange={(val) => handleMapPastPaper(group.assignmentId, val)}
                                className="[&>button]:h-10 [&>button]:py-0 [&>button]:rounded-full [&>button]:text-xs"
                              />
                            ) : (
                              <span className="text-xs text-amber-600 font-semibold">
                                Start Python backend to map saved papers
                              </span>
                            )}
                          </div>
                        )}
                        {group.mappedPaperId && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const matched = savedPapers.find((p) => p.id === group.mappedPaperId);
                                setBoundariesTarget({
                                  paperId: group.mappedPaperId!,
                                  title: group.title,
                                  initialBoundaries: matched?.grade_boundaries ?? null,
                                });
                              }}
                              className="h-10 px-3.5 rounded-full bg-white hover:bg-[#ff8c12]/10 border border-[#26192e]/15 hover:border-[#ff8c12]/40 text-[#26192e] text-xs font-bold transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5"
                              title="View official grade boundaries for this paper"
                            >
                              <svg className="w-3.5 h-3.5 text-[#ff8c12]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="8" r="6" />
                                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                              </svg>
                              Boundaries
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSolutionsTarget({
                                  paperId: group.mappedPaperId!,
                                  title: group.title,
                                })
                              }
                              className="h-10 px-4 rounded-full bg-[#26192e] hover:bg-[#3a2846] text-white text-xs font-bold transition-all cursor-pointer shrink-0"
                              title="Browse all worked-solution images for this paper"
                            >
                              Worked Solutions
                            </button>
                          </>
                        )}
                        {(() => {
                          const unreviewedIds = group.items
                            .filter(
                              (it) =>
                                it.submission_status === "AI_GRADED" ||
                                it.submission_status === "GRADED"
                            )
                            .map((it) => it.id);
                          if (unreviewedIds.length === 0) return null;
                          const isGrpApproving = approvingGroupId === group.assignmentId;
                          return (
                            <button
                              type="button"
                              disabled={isGrpApproving}
                              onClick={() =>
                                handleApproveSubmissions(unreviewedIds, "group", group.assignmentId)
                              }
                              className="h-10 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5 disabled:opacity-60"
                              title={`Approve all ${unreviewedIds.length} AI-graded report(s) for this task`}
                            >
                              {isGrpApproving ? (
                                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                                  <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                                </svg>
                              ) : (
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M20 6 9 17l-5-5" />
                                </svg>
                              )}
                              {isGrpApproving ? "Approving..." : `Approve All (${unreviewedIds.length})`}
                            </button>
                          );
                        })()}
                      </div>
                    ) : (() => {
                      const unreviewedIds = group.items
                        .filter(
                          (it) =>
                            it.submission_status === "AI_GRADED" ||
                            it.submission_status === "GRADED"
                        )
                        .map((it) => it.id);
                      if (unreviewedIds.length === 0) return null;
                      const isGrpApproving = approvingGroupId === group.assignmentId;
                      return (
                        <button
                          type="button"
                          disabled={isGrpApproving}
                          onClick={() =>
                            handleApproveSubmissions(unreviewedIds, "group", group.assignmentId)
                          }
                          className="h-10 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5 disabled:opacity-60"
                          title={`Approve all ${unreviewedIds.length} AI-graded report(s) for this task`}
                        >
                          {isGrpApproving ? "Approving..." : `Approve All (${unreviewedIds.length})`}
                        </button>
                      );
                    })()}

                    {pendingInGroup > 0 && (
                      <button
                        type="button"
                        disabled={
                          isBatchGrading ||
                          isSavingMap ||
                          submittingBatchId === `batch:${group.assignmentId}` ||
                          (isPastPaper && !group.mappedPaperId)
                        }
                        onClick={(e) =>
                          openGradeMenu(e, {
                            id: `batch:${group.assignmentId}`,
                            mode: "batch",
                            group,
                          })
                        }
                        className="h-10 px-4 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer inline-flex items-center gap-2 shrink-0"
                      >
                        {isBatchGrading || submittingBatchId === `batch:${group.assignmentId}` ? (
                          <span className="flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                              <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                            </svg>
                            Grading All...
                          </span>
                        ) : (
                          <span>Grade All Pending ({pendingInGroup})</span>
                        )}
                      </button>
                    )}
                    <MarkbookExportMenu title={group.title} items={group.items} />
                  </div>
                </div>

                {/* Q1..QN Class Heatmap Strip */}
                <QuestionHeatmapStrip
                  items={group.items}
                  onSelectQuestion={(qNum) => setCrossClassTarget({ group, qNum })}
                />

                {/* Submissions Table for this Assignment */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border/60 text-[10px] font-extrabold uppercase tracking-wider text-muted">
                        <th className="py-2.5 px-5">Student</th>
                        <th className="py-2.5 px-4">Submitted</th>
                        <th className="py-2.5 px-4">Score</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {group.items.map((item) => {
                        const isPending = item.submission_status === "PENDING_GRADING";
                        const isBatchPending = item.submission_status === "BATCH_PENDING";
                        const isDeferredPending = item.submission_status === "DEFERRED_GRADING";
                        const isQueuedAsync = isBatchPending || isDeferredPending;
                        const isRowGrading = gradingRowId === item.id;
                        const effectiveScore =
                          item.teacher_score_override !== null &&
                          item.teacher_score_override !== undefined
                            ? item.teacher_score_override
                            : item.total_marks_awarded;

                        return (
                          <tr key={item.id} className="hover:bg-surface-hover/30 transition-colors">
                            <td className="py-3 px-5">
                              <p className="font-extrabold text-foreground">{item.student_name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {item.candidate_number && (
                                  <span className="text-[10px] font-mono text-muted">
                                    #{item.candidate_number}
                                  </span>
                                )}
                                {item.is_late && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-bold">
                                    Late
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 text-muted">
                              {new Date(item.created_at).toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>

                            <td className="py-3 px-4">
                              {isBatchPending ? (
                                <span className="text-sky-600 dark:text-sky-400 font-semibold text-[11px]">
                                  Queued · Ready within 24h
                                </span>
                              ) : isDeferredPending ? (
                                <span className="text-amber-700 dark:text-amber-300 font-semibold text-[11px]">
                                  Still cooking · Progress saved
                                </span>
                              ) : isPending ? (
                                <span className="text-muted font-semibold">
                                  — / {item.total_marks_available}
                                </span>
                              ) : (
                                <div>
                                  <span className="font-extrabold text-foreground">
                                    {effectiveScore} / {item.total_marks_available}
                                  </span>
                                  <span className="ml-1.5 text-[11px] font-bold text-primary">
                                    ({item.percentage}) · {item.grade}
                                  </span>
                                  <SubmissionBadges
                                    nearMiss={computeNearMissInfo(
                                      effectiveScore,
                                      item.total_marks_available,
                                      item.paper_id
                                        ? boundariesByPaperId.get(item.paper_id) ?? null
                                        : null,
                                      activeCohort?.grading_scale
                                    )}
                                    copyHits={copyPatterns.get(item.id) || null}
                                  />
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  isPending
                                    ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                                    : isBatchPending
                                    ? "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                                    : isDeferredPending
                                    ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200"
                                    : item.submission_status === "REVIEWED"
                                    ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                    : "bg-primary/15 text-primary"
                                }`}
                              >
                                {isQueuedAsync && (
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                      isDeferredPending ? "bg-amber-500" : "bg-sky-500"
                                    }`}
                                  />
                                )}
                                {isPending
                                  ? "Pending"
                                  : isBatchPending
                                  ? "Batch · Within 24h"
                                  : isDeferredPending
                                  ? "Cooking · Auto-resuming"
                                  : item.submission_status === "REVIEWED"
                                  ? "Reviewed"
                                  : "AI Graded"}
                              </span>
                            </td>

                            <td className="py-3 px-5 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleViewSourcePdf(item, group.title)}
                                  className="px-3 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground transition-all cursor-pointer"
                                  title="View original submitted PDF before or after grading"
                                >
                                  View PDF
                                </button>
                                {isQueuedAsync && (
                                  <button
                                    type="button"
                                    disabled={syncingBatchId === item.id}
                                    onClick={() => handleCheckBatchStatus(item.id)}
                                    className="px-3 py-1.5 rounded-full bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-700 dark:text-sky-300 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
                                  >
                                    {syncingBatchId === item.id ? "Checking..." : "Check Status"}
                                  </button>
                                )}
                                {!isPending && !isQueuedAsync && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReviewTarget({
                                        submissionId: item.id,
                                        studentName: item.student_name,
                                        candidateNumber: item.candidate_number,
                                        assignmentTitle: group.title,
                                        totalAwarded: effectiveScore,
                                        totalAvailable: item.total_marks_available,
                                        percentage: item.percentage,
                                        grade: item.grade,
                                        teacherScoreOverride: item.teacher_score_override,
                                        teacherFeedback: item.teacher_feedback,
                                        reportData: item.report_data,
                                      })
                                    }
                                    className="px-3.5 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground transition-all cursor-pointer"
                                  >
                                    View Report
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!!downloadingMarkedId}
                                    onClick={() => handleMarkedPaperPdf(item, group.title)}
                                    className="px-3.5 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-700 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer"
                                    title="Preview & download student paper annotated with red-ink marks & stamp"
                                  >
                                    {downloadingMarkedId === item.id ? "Loading Marked PDF..." : "Marked PDF"}
                                  </button>
                                  {(() => {
                                    const rd = item.report_data || {};
                                    const topNotes: string[] = Array.isArray(rd.manual_review_items)
                                      ? rd.manual_review_items.map(String)
                                      : [];
                                    const qNotes: string[] = Array.isArray(rd.questions)
                                      ? rd.questions.flatMap((q: any) =>
                                          Array.isArray(q?.review_notes) ? q.review_notes.map(String) : []
                                        )
                                      : [];
                                    const allNotes = Array.from(new Set([...topNotes, ...qNotes])).filter(Boolean);
                                    const hasFlags = Boolean(rd.needs_manual_review) || allNotes.length > 0;
                                    return (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTeacherNotesTarget({
                                            item,
                                            assignmentTitle: group.title,
                                            notes: allNotes,
                                            needsReview: hasFlags,
                                          })
                                        }
                                        className={`relative p-1.5 rounded-full border transition-all cursor-pointer ${
                                          hasFlags
                                            ? "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-700"
                                            : "bg-surface-hover hover:bg-muted-light border-border text-muted"
                                        }`}
                                        title={
                                          hasFlags
                                            ? `Teacher verification required (${allNotes.length} note${allNotes.length === 1 ? "" : "s"})`
                                            : "Teacher verification notes (none flagged)"
                                        }
                                      >
                                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M9 18h6" />
                                          <path d="M10 22h4" />
                                          <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
                                        </svg>
                                        {allNotes.length > 0 && (
                                          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                                            {allNotes.length}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })()}
                                  {item.submission_status !== "REVIEWED" && (
                                    <button
                                      type="button"
                                      disabled={approvingId === item.id}
                                      onClick={() => handleApproveSubmissions([item.id], "single", item.id)}
                                      className="p-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-600 border border-emerald-500/35 text-emerald-700 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                                      title="Quick approve this student's report"
                                    >
                                      {approvingId === item.id ? (
                                        <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                                          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                                          <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                                        </svg>
                                      ) : (
                                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M20 6 9 17l-5-5" />
                                        </svg>
                                      )}
                                    </button>
                                  )}
                                </>
                                )}

                                {isQueuedAsync ? (
                                  <button
                                    type="button"
                                    disabled={cancellingBatchId === item.id}
                                    onClick={() => handleCancelBatch(item.id)}
                                    className="px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                                  >
                                    {cancellingBatchId === item.id
                                      ? "Cancelling..."
                                      : isDeferredPending
                                      ? "Cancel"
                                      : "Cancel Batch"}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isRowGrading || isBatchGrading || submittingBatchId === item.id}
                                    onClick={(e) =>
                                      openGradeMenu(e, {
                                        id: item.id,
                                        mode: "row",
                                        item,
                                        group,
                                      })
                                    }
                                    className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                      isPending
                                        ? "bg-secondary hover:bg-[#1a1020] text-white shadow-xs"
                                        : "bg-primary/10 hover:bg-primary/20 text-primary"
                                    }`}
                                  >
                                    {isRowGrading || submittingBatchId === item.id ? (
                                      <span className="flex items-center gap-1.5">
                                        <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                                          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                                          <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                                        </svg>
                                        {submittingBatchId === item.id ? "Queueing..." : "Grading..."}
                                      </span>
                                    ) : (
                                      <span>{isPending ? "Grade" : "Re-grade"}</span>
                                    )}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Diagnostic Report & Teacher Review Modal */}
      {reviewTarget && (
        <ReportReviewModal
          isOpen={!!reviewTarget}
          onClose={() => setReviewTarget(null)}
          onSaved={fetchQueue}
          submissionId={reviewTarget.submissionId}
          studentName={reviewTarget.studentName}
          candidateNumber={reviewTarget.candidateNumber}
          assignmentTitle={reviewTarget.assignmentTitle}
          totalAwarded={reviewTarget.totalAwarded}
          totalAvailable={reviewTarget.totalAvailable}
          percentage={reviewTarget.percentage}
          grade={reviewTarget.grade}
          teacherScoreOverride={reviewTarget.teacherScoreOverride}
          teacherFeedback={reviewTarget.teacherFeedback}
          reportData={reviewTarget.reportData}
        />
      )}

      {/* Marked Paper PDF Preview Modal */}
      <PdfPreviewModal
        isOpen={pdfPreview.open}
        onClose={closePdfPreview}
        title={pdfPreview.title}
        subtitle={pdfPreview.subtitle}
        pdfUrl={pdfPreview.url}
        fileName={pdfPreview.fileName}
        isLoading={pdfPreview.loading}
      />

      {/* Worked Solutions Gallery Modal */}
      <WorkedSolutionsModal
        isOpen={!!solutionsTarget}
        onClose={() => setSolutionsTarget(null)}
        paperId={solutionsTarget?.paperId || null}
        title={solutionsTarget?.title || ""}
      />

      {/* Teacher Verification & Notes Modal (Lamp Button) */}
      {teacherNotesTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setTeacherNotesTarget(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white border border-border shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#26192e] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18h6" />
                    <path d="M10 22h4" />
                    <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
                  </svg>
                </span>
                <div>
                  <h3 className="text-sm font-bold">Teacher Verification &amp; Notes</h3>
                  <p className="text-[11px] text-white/75">
                    {teacherNotesTarget.item.student_name} · {teacherNotesTarget.assignmentTitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTeacherNotesTarget(null)}
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              {teacherNotesTarget.notes.length > 0 ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 space-y-2">
                  <p className="text-xs font-bold text-amber-900">
                    Teacher verification required — independent AI reads of the handwriting disagreed on:
                  </p>
                  <ul className="space-y-1.5 text-xs text-amber-950 list-disc pl-4">
                    {teacherNotesTarget.notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-900 font-medium">
                  No handwriting disagreements or manual verification flags were raised for this submission.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTeacherNotesTarget(null)}
                  className="px-4 py-2 rounded-full border border-border text-xs font-bold text-foreground hover:bg-surface-hover cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const t = teacherNotesTarget;
                    setTeacherNotesTarget(null);
                    const eff =
                      t.item.teacher_score_override !== null && t.item.teacher_score_override !== undefined
                        ? t.item.teacher_score_override
                        : t.item.total_marks_awarded;
                    setReviewTarget({
                      submissionId: t.item.id,
                      studentName: t.item.student_name,
                      candidateNumber: t.item.candidate_number,
                      assignmentTitle: t.assignmentTitle,
                      totalAwarded: eff,
                      totalAvailable: t.item.total_marks_available,
                      percentage: t.item.percentage,
                      grade: t.item.grade,
                      teacherScoreOverride: t.item.teacher_score_override,
                      teacherFeedback: t.item.teacher_feedback,
                      reportData: t.item.report_data,
                    });
                  }}
                  className="px-4 py-2 rounded-full bg-[#26192e] text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Open Report &amp; Override
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Grade Now vs Batch Grade Popover (never clipped by table overflow or viewport bottom) */}
      {gradeMenu && (
        <div
          ref={gradeMenuRef}
          style={{
            ...(gradeMenu.bottom !== undefined
              ? { bottom: gradeMenu.bottom }
              : { top: gradeMenu.top }),
            right: gradeMenu.right,
          }}
          className="fixed z-[80] w-64 rounded-2xl border border-border bg-surface shadow-2xl p-1.5 space-y-1 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          <button
            type="button"
            onClick={() => {
              const m = gradeMenu;
              setGradeMenu(null);
              if (m.mode === "row" && m.item) {
                handleGradeRow(m.item, m.group);
              } else {
                handleGradeAllPending(m.group);
              }
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-muted-light text-left transition-colors cursor-pointer"
          >
            <p className="text-xs font-extrabold text-foreground">
              {gradeMenu.mode === "batch" ? "Grade All Now" : "Grade Now"}
            </p>
            <p className="text-[10px] text-muted">Instant AI grading (~1–2 min)</p>
          </button>

          <div className="relative group/batch">
            <button
              type="button"
              disabled={gradeMenu.group.type !== "pastpaper"}
              onClick={() =>
                handleBatchSubmit({
                  submissionId: gradeMenu.mode === "row" ? gradeMenu.item?.id : undefined,
                  assignmentId:
                    gradeMenu.mode === "batch" ? gradeMenu.group.assignmentId : undefined,
                  paperTitle:
                    savedPapers.find((p) => p.id === gradeMenu.group.mappedPaperId)
                      ?.paper_title || gradeMenu.group.title,
                  group: gradeMenu.group,
                })
              }
              className="w-full px-3 py-2 rounded-xl hover:bg-primary/10 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-primary">
                  {gradeMenu.mode === "batch" ? "Batch Grade All" : "Batch Grade"}
                </p>
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-primary/15 text-primary">
                  {gradeMenu.group.type === "pastpaper" ? "Overnight" : "Past Papers only"}
                </span>
              </div>
              <p className="text-[10px] text-muted">
                {gradeMenu.group.type === "pastpaper"
                  ? "Ready within 24 hours"
                  : "Use Grade Now for this task type"}
              </p>
            </button>

            {/* Hover explanation tooltip */}
            <div className="pointer-events-none opacity-0 group-hover/batch:opacity-100 transition-opacity duration-150 absolute right-full top-1/2 -translate-y-1/2 mr-2 w-56 rounded-xl border border-border bg-secondary text-white p-2.5 shadow-xl text-[10px] leading-relaxed">
              <p className="font-extrabold text-primary mb-0.5">Overnight Background Queue</p>
              <p className="text-white/85">
                Same full AI marking quality without waiting. Submit and move on — your graded report will be ready automatically within 24 hours.
              </p>
            </div>
          </div>
        </div>
      )}

      <GradeBoundariesViewModal
        open={!!boundariesTarget}
        paperId={boundariesTarget?.paperId || null}
        title={boundariesTarget?.title}
        initialBoundaries={boundariesTarget?.initialBoundaries ?? null}
        onClose={() => setBoundariesTarget(null)}
      />

      {crossClassTarget && (
        <CrossClassQuestionModal
          isOpen={!!crossClassTarget}
          onClose={() => setCrossClassTarget(null)}
          assignmentTitle={crossClassTarget.group.title}
          questionNumber={crossClassTarget.qNum}
          items={
            assignmentGroups.find(
              (g) => g.assignmentId === crossClassTarget.group.assignmentId
            )?.items ?? crossClassTarget.group.items
          }
          onSaved={() => {
            void fetchQueue();
          }}
        />
      )}
    </div>
  );
}
