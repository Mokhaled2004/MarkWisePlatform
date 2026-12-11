"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useCohort } from "@/lib/context/CohortContext";
import { useAuth } from "@/lib/context/AuthContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CreateAssignmentModal } from "@/components/assignments/CreateAssignmentModal";
import { EditAssignmentModal } from "@/components/assignments/EditAssignmentModal";
import { SubmissionRosterModal } from "@/components/assignments/SubmissionRosterModal";
import { OfflineScanUploadModal } from "@/components/assignments/OfflineScanUploadModal";
import { WorkedSolutionsModal } from "@/components/reports/WorkedSolutionsModal";
import type { ResourceItem } from "@/components/assignments/ResourceAttachmentsEditor";
import { CatLoader } from "@/components/ui/CatLoader";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";

interface ExamItem {
  id: string;
  access_code: string;
  teacher_id: string;
  cohort_id: string;
  cohort_name: string;
  title: string;
  description?: string;
  subject_code: string;
  paper_id?: string;
  type?: string;
  duration_minutes?: number | null;
  is_online?: boolean;
  resources?: ResourceItem[];
  total_marks: number;
  deadline: string;
  allow_late: boolean;
  is_active: boolean;
  created_at: string;
  submissions_count: number;
  my_submission?: {
    id: string;
    submission_status: string;
    grade?: string | null;
    total_marks_awarded?: number;
    total_marks_available?: number;
    created_at?: string;
  } | null;
}

export default function ExamsPage() {
  const { activeCohort, activeCohortId } = useCohort();
  const { isTeacher, role } = useAuth();
  const { toast } = useToast();
  const isStudent = !isTeacher && role === "student";

  const [examsList, setExamsList] = useState<ExamItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalExam, setEditModalExam] = useState<ExamItem | null>(null);
  const [rosterModalExam, setRosterModalExam] = useState<ExamItem | null>(null);
  const [offlineUploadExam, setOfflineUploadExam] = useState<ExamItem | null>(null);
  const [solutionsTarget, setSolutionsTarget] = useState<{ paperId: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Copy URL state helper
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "exam" | "quiz" | "active" | "due">("all");

  // Layout View Mode (Cards vs Table)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const fetchExams = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const url = activeCohortId
        ? `/api/assignments?cohort_id=${encodeURIComponent(activeCohortId)}&type=exam_quiz`
        : `/api/assignments?type=exam_quiz`;

      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load exams");
      }

      setExamsList(data.assignments || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching exams");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  const handleCopyLink = (code: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const fullUrl = `${origin}/submit/${code}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedCode(code);
    setTimeout(() => {
      setCopiedCode(null);
    }, 2200);
  };

  const handleToggleActive = async (exam: ExamItem) => {
    try {
      const res = await fetch(`/api/assignments?code=${encodeURIComponent(exam.access_code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !exam.is_active }),
      });
      if (!res.ok) throw new Error("Failed to toggle status");
      toast.success(exam.is_active ? "Dropzone Closed" : "Dropzone Reopened", exam.title);
      fetchExams();
    } catch {
      toast.error("Error", "Could not update status.");
    }
  };

  const handleDeleteExam = (exam: ExamItem) => {
    setDeleteTarget(exam);
  };

  const confirmDeleteExam = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(`/api/assignments?code=${encodeURIComponent(deleteTarget.access_code)}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to delete");
      toast.info("Deleted", deleteTarget.title);
      setDeleteTarget(null);
      fetchExams();
    } catch {
      toast.error("Delete Failed", "Could not delete this item.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredExams = examsList.filter((asg) => {
    const isDue = new Date() > new Date(asg.deadline);
    const matchesSearch =
      asg.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asg.access_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asg.subject_code.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTab =
      filterTab === "all"
        ? true
        : filterTab === "exam"
        ? asg.type === "exam" || !asg.type
        : filterTab === "quiz"
        ? asg.type === "quiz"
        : filterTab === "active"
        ? !isDue
        : isDue;

    return matchesSearch && matchesTab;
  });

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      
      {/* Top Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Assessment Hub
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isStudent ? "My Exams & Quizzes" : "Exams & Quizzes"}
          </h1>
          <p className="text-sm text-muted mt-1">
            {isStudent
              ? "View mock exams and quizzes for your enrolled cohorts, check deadlines, and submit your answer papers."
              : "Schedule mock exams and quizzes. Set topics, scheduled date, and duration with automated student upload dropzones."}
          </p>
        </div>

        {/* Action Controls (Teacher Only) */}
        {!isStudent && (
          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <button
              onClick={() => setCreateModalOpen(true)}
              className="h-10 px-5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              <span>Create Exam / Quiz</span>
            </button>
          </div>
        )}
      </div>

      {/* Search, Filter & Layout View Switcher */}
      {examsList.length > 0 && (
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 pt-1">
          {/* Search Input */}
          <div className="relative max-w-sm w-full">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search exam title, code, or syllabus..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary focus:ring-1 focus:ring-secondary/20 outline-hidden transition-all shadow-2xs"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end flex-wrap">
            {/* Segmented Filter Tabs */}
            <div className="flex items-center h-10 bg-surface border border-border rounded-full p-1 gap-1 shadow-2xs overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "all"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                All ({examsList.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("exam")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "exam"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Mock Exams ({examsList.filter((a) => a.type === "exam" || !a.type).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("quiz")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "quiz"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Quizzes ({examsList.filter((a) => a.type === "quiz").length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("active")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "active"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Active ({examsList.filter((a) => new Date() <= new Date(a.deadline)).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("due")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "due"
                    ? "bg-amber-600 text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Past Due ({examsList.filter((a) => new Date() > new Date(a.deadline)).length})
              </button>
            </div>

            {/* Layout Toggle: Cards vs Table */}
            <div className="flex items-center h-10 bg-surface border border-border rounded-full p-1 gap-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                  viewMode === "cards"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
                title="Grid Card View"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                  viewMode === "table"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
                title="Table List View"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Content Rendering */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading scheduled exams..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            onClick={fetchExams}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : examsList.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <div className="w-16 h-16 rounded-3xl bg-secondary-light flex items-center justify-center mb-4 text-secondary shadow-xs">
            <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          </div>
          <h3 className="text-lg font-extrabold text-foreground tracking-tight">
            No Scheduled Exams Yet
          </h3>
          <p className="text-xs text-muted max-w-sm mt-1.5 leading-relaxed">
            {isStudent
              ? activeCohort
                ? `There are no scheduled exams or quizzes for ${activeCohort.name} yet.`
                : "No exams or quizzes scheduled across your enrolled cohorts yet."
              : activeCohort
              ? `There are no scheduled exams for ${activeCohort.name}. Click below to schedule your first exam.`
              : "No exams scheduled across your cohorts. Click below to schedule your first exam."}
          </p>
          {!isStudent && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="mt-5 px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              <span>Schedule Exam</span>
            </button>
          )}
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-bold text-muted">No exams match your filter.</p>
        </div>
      ) : viewMode === "cards" ? (
        /* Grid Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredExams.map((exam) => {
            const isDue = new Date() > new Date(exam.deadline);
            const deadlineDate = new Date(exam.deadline).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={exam.id}
                className="bg-surface rounded-3xl border border-border/80 p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between group relative"
              >
                <div>
                  {/* Status & Subject Header */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold tracking-wide uppercase">
                        {exam.cohort_name || "General Cohort"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          exam.type === "quiz"
                            ? "bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        {exam.type === "quiz" ? "Quiz" : "Mock Exam"}
                      </span>
                      {exam.duration_minutes && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-hover text-muted border border-border">
                          {exam.duration_minutes} min
                        </span>
                      )}
                      {exam.is_online === false && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 border border-amber-500/20">
                          Offline / In-Person
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isDue
                          ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {isDue ? "Ended" : "Active"}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-base font-extrabold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                    {exam.title}
                  </h3>

                  {exam.description && (
                    <p className="text-xs text-muted mt-1 line-clamp-2 leading-relaxed">
                      {exam.description}
                    </p>
                  )}

                  {/* Meta Details */}
                  <div className="mt-4 pt-3 border-t border-border/60 grid grid-cols-2 gap-2 text-xs text-muted">
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted/70 tracking-wider">
                        Max Marks
                      </p>
                      <p className="font-extrabold text-foreground">{exam.total_marks} pts</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted/70 tracking-wider">
                        Cut-off
                      </p>
                      <p className="font-semibold text-foreground truncate">{deadlineDate}</p>
                    </div>
                  </div>

                  {/* Attached Resources (PDFs & Links) + Auto Question Paper + Worked Solutions */}
                  {((Array.isArray(exam.resources) && exam.resources.length > 0) ||
                    Boolean(exam.paper_id)) && (
                    <div className="mt-3 pt-2.5 border-t border-border/50 flex flex-wrap gap-1.5">
                      {exam.paper_id && (
                        <a
                          href={`/api/grading/papers/qp?paper_id=${encodeURIComponent(exam.paper_id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[10px] font-bold text-foreground transition-colors"
                          title="View / Download Official Question Paper PDF"
                        >
                          <span className="text-rose-600">PDF</span>
                          <span>Question Paper</span>
                        </a>
                      )}
                      {exam.paper_id && (!isStudent || isDue) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSolutionsTarget({
                              paperId: exam.paper_id!,
                              title: exam.title,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#26192e] hover:bg-[#3a2846] text-white text-[10px] font-bold transition-colors cursor-pointer"
                          title="View official worked-solution images"
                        >
                          <span className="text-amber-300">SOL</span>
                          <span>Worked Solutions</span>
                        </button>
                      )}
                      {Array.isArray(exam.resources) &&
                        exam.resources.map((res) => (
                          <a
                            key={res.id}
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[10px] font-bold text-foreground transition-colors"
                            title={res.kind === "pdf" ? `View / Download ${res.title}` : `Open ${res.title}`}
                          >
                            <span className={res.kind === "pdf" ? "text-rose-600" : "text-primary"}>
                              {res.kind === "pdf" ? "PDF" : "LINK"}
                            </span>
                            <span className="truncate max-w-[120px]">{res.title}</span>
                          </a>
                        ))}
                    </div>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="mt-5 pt-3 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                  {isStudent ? (
                    exam.is_online === false ? (
                      <div className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-surface-hover border border-border text-muted text-xs font-bold select-none">
                        <span>In-Person Assessment &bull; No Online Upload</span>
                      </div>
                    ) : exam.my_submission ? (
                      <div className="w-full flex items-center gap-2">
                        <div className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 text-xs font-bold select-none cursor-default">
                          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                          <span className="truncate">
                            {exam.my_submission.submission_status === "GRADED" ||
                            exam.my_submission.submission_status === "AI_GRADED"
                              ? `Submitted • Graded (${exam.my_submission.total_marks_awarded ?? 0}/${exam.my_submission.total_marks_available ?? exam.total_marks})`
                              : "Submitted • Pending Grading"}
                          </span>
                        </div>
                        {!isDue && exam.is_active && (
                          <Link
                            href={`/submit/${exam.access_code}`}
                            className="px-3.5 py-2 rounded-full bg-surface hover:bg-background border border-border text-xs font-bold text-foreground transition-colors shrink-0"
                            title="Replace submitted PDF before due date"
                          >
                            Replace PDF
                          </Link>
                        )}
                      </div>
                    ) : !exam.is_active ? (
                      <span className="w-full py-2 rounded-full bg-surface-hover border border-border text-muted text-xs font-bold text-center select-none cursor-not-allowed">
                        Dropzone Closed
                      </span>
                    ) : isDue && !exam.allow_late ? (
                      <span className="w-full py-2 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-700 text-xs font-bold text-center select-none cursor-not-allowed">
                        Deadline Passed
                      </span>
                    ) : (
                      <Link
                        href={`/submit/${exam.access_code}`}
                        className="w-full py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold text-center shadow-xs transition-all"
                      >
                        Submit &rarr;
                      </Link>
                    )
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        {exam.is_online !== false ? (
                          <button
                            type="button"
                            onClick={() => handleCopyLink(exam.access_code)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground transition-all cursor-pointer"
                            title="Copy Student Dropzone Link"
                          >
                            <span>{copiedCode === exam.access_code ? "Copied!" : "Drop Link"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setOfflineUploadExam(exam)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-bold text-amber-800 transition-all cursor-pointer"
                            title="Upload scanned offline student papers"
                          >
                            <span>Upload Scan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditModalExam(exam)}
                          className="p-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-muted hover:text-foreground cursor-pointer"
                          title="Edit"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        {exam.is_online !== false && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(exam)}
                            className="px-2 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[10px] font-bold text-muted hover:text-foreground cursor-pointer"
                            title={exam.is_active ? "Close Dropzone" : "Reopen Dropzone"}
                          >
                            {exam.is_active ? "Close" : "Reopen"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteExam(exam)}
                          className="p-1.5 rounded-full bg-surface-hover hover:bg-rose-500/15 border border-border text-muted hover:text-rose-600 cursor-pointer"
                          title="Delete"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setRosterModalExam(exam)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary text-white text-[11px] font-bold shadow-xs hover:bg-[#1a1020] transition-all cursor-pointer"
                      >
                        <span>Submissions</span>
                        <span className="w-5 h-5 rounded-full bg-primary/20 text-primary text-[10px] font-extrabold flex items-center justify-center">
                          {exam.submissions_count}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table List View */
        <div className="bg-surface rounded-3xl border border-border/80 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border/80 bg-surface-hover/50 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  <th className="py-3.5 px-5">Exam Title</th>
                  <th className="py-3.5 px-4">Cohort</th>
                  <th className="py-3.5 px-4">Marks</th>
                  <th className="py-3.5 px-4">Deadline</th>
                  <th className="py-3.5 px-4">Status</th>
                  {!isStudent && <th className="py-3.5 px-4">Drop Code</th>}
                  <th className="py-3.5 px-5 text-right">{isStudent ? "Submission" : "Submissions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredExams.map((exam) => {
                  const isDue = new Date() > new Date(exam.deadline);
                  const deadlineDate = new Date(exam.deadline).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <tr key={exam.id} className="hover:bg-surface-hover/30 transition-colors">
                      <td className="py-3.5 px-5 font-bold text-foreground">
                        {exam.title}
                      </td>
                      <td className="py-3.5 px-4 text-muted">
                        <span className="px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                          {exam.cohort_name || "General"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-foreground">
                        {exam.total_marks} pts
                      </td>
                      <td className="py-3.5 px-4 text-muted">
                        {deadlineDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isDue
                              ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                              : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {isDue ? "Ended" : "Active"}
                        </span>
                      </td>
                      {!isStudent && (
                        <td className="py-3.5 px-4">
                          {exam.is_online === false ? (
                            <span className="text-[11px] font-bold text-amber-700">In-Person</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCopyLink(exam.access_code)}
                              className="font-mono text-[11px] font-bold text-primary hover:underline cursor-pointer"
                            >
                              {copiedCode === exam.access_code ? "Copied!" : exam.access_code}
                            </button>
                          )}
                        </td>
                      )}
                      <td className="py-3.5 px-5 text-right">
                        {isStudent ? (
                          exam.is_online === false ? (
                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-surface-hover border border-border text-muted text-[11px] font-bold">
                              In-Person &bull; No Upload
                            </span>
                          ) : exam.my_submission ? (
                            <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 text-[11px] font-bold select-none cursor-default">
                                {exam.my_submission.submission_status === "GRADED" ||
                                exam.my_submission.submission_status === "AI_GRADED"
                                  ? `Submitted (${exam.my_submission.total_marks_awarded ?? 0}/${exam.my_submission.total_marks_available ?? exam.total_marks})`
                                  : "Submitted"}
                              </span>
                              {!isDue && exam.is_active && (
                                <Link
                                  href={`/submit/${exam.access_code}`}
                                  className="px-2.5 py-1 rounded-full bg-surface hover:bg-background border border-border text-[11px] font-bold text-foreground transition-colors"
                                >
                                  Replace PDF
                                </Link>
                              )}
                            </div>
                          ) : !exam.is_active ? (
                            <span className="text-[11px] font-bold text-muted">Closed</span>
                          ) : isDue && !exam.allow_late ? (
                            <span className="text-[11px] font-bold text-amber-700">Deadline Passed</span>
                          ) : (
                            <Link
                              href={`/submit/${exam.access_code}`}
                              className="px-3 py-1 rounded-full bg-secondary text-white text-[11px] font-bold hover:bg-[#1a1020] transition-colors"
                            >
                              Submit &rarr;
                            </Link>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => setRosterModalExam(exam)}
                            className="px-3 py-1 rounded-full bg-secondary text-white text-[11px] font-bold hover:bg-[#1a1020] transition-colors cursor-pointer"
                          >
                            {exam.submissions_count} papers
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Teacher Modals */}
      {!isStudent && (
        <>
          <CreateAssignmentModal
            isOpen={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
            onSuccess={fetchExams}
            mode="exam"
          />

          <EditAssignmentModal
            isOpen={!!editModalExam}
            onClose={() => setEditModalExam(null)}
            onSuccess={fetchExams}
            assignment={editModalExam}
          />

          {rosterModalExam && (
            <SubmissionRosterModal
              isOpen={!!rosterModalExam}
              onClose={() => {
                setRosterModalExam(null);
                fetchExams();
              }}
              assignmentCode={rosterModalExam.access_code}
              assignmentTitle={rosterModalExam.title}
            />
          )}

          <OfflineScanUploadModal
            isOpen={!!offlineUploadExam}
            onClose={() => setOfflineUploadExam(null)}
            onSuccess={fetchExams}
            assignment={offlineUploadExam}
          />
        </>
      )}

      <WorkedSolutionsModal
        isOpen={!!solutionsTarget}
        onClose={() => setSolutionsTarget(null)}
        paperId={solutionsTarget?.paperId || null}
        title={solutionsTarget?.title || ""}
      />

      <ConfirmDeleteModal
        isOpen={!!deleteTarget}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        onConfirm={confirmDeleteExam}
        title="Delete Exam / Quiz?"
        itemName={deleteTarget?.title}
        description="All student submissions, uploaded PDFs, and grading reports for this exam will be permanently deleted."
        confirmLabel="Delete"
        isDeleting={isDeleting}
      />
    </div>
  );
}
