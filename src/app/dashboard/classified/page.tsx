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

interface ClassifiedItem {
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

export default function ClassifiedPage() {
  const { activeCohort, activeCohortId } = useCohort();
  const { isTeacher, role } = useAuth();
  const { toast } = useToast();
  const isStudent = !isTeacher && role === "student";

  const [classifiedList, setClassifiedList] = useState<ClassifiedItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalItem, setEditModalItem] = useState<ClassifiedItem | null>(null);
  const [rosterModalItem, setRosterModalItem] = useState<ClassifiedItem | null>(null);
  const [offlineUploadItem, setOfflineUploadItem] = useState<ClassifiedItem | null>(null);
  const [solutionsTarget, setSolutionsTarget] = useState<{ paperId: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassifiedItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Copy URL state helper
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "classified" | "pastpaper" | "active" | "due">("all");

  // Layout View Mode (Cards vs Table)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const fetchClassified = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const url = activeCohortId
        ? `/api/assignments?cohort_id=${encodeURIComponent(activeCohortId)}&type=classified_pastpaper`
        : `/api/assignments?type=classified_pastpaper`;

      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load classified pastpapers");
      }

      setClassifiedList(data.assignments || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching classified papers");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchClassified();
  }, [fetchClassified]);

  const handleCopyLink = (code: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const fullUrl = `${origin}/submit/${code}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedCode(code);
    setTimeout(() => {
      setCopiedCode(null);
    }, 2200);
  };

  const handleToggleActive = async (item: ClassifiedItem) => {
    try {
      const res = await fetch(`/api/assignments?code=${encodeURIComponent(item.access_code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      if (!res.ok) throw new Error("Failed to toggle status");
      toast.success(item.is_active ? "Dropzone Closed" : "Dropzone Reopened", item.title);
      fetchClassified();
    } catch {
      toast.error("Error", "Could not update status.");
    }
  };

  const handleDeleteItem = (item: ClassifiedItem) => {
    setDeleteTarget(item);
  };

  const confirmDeleteItem = async () => {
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
      fetchClassified();
    } catch {
      toast.error("Delete Failed", "Could not delete this item.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredItems = classifiedList.filter((item) => {
    const isDue = new Date() > new Date(item.deadline);
    const matchesSearch =
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.access_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.subject_code.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTab =
      filterTab === "all"
        ? true
        : filterTab === "classified"
        ? item.type === "classified" || !item.type
        : filterTab === "pastpaper"
        ? item.type === "pastpaper"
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
            <span className="w-2.5 h-2.5 rounded-full bg-secondary-light border border-secondary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-muted">
              Topical Question Sets
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Classified &amp; Pastpapers
          </h1>
          <p className="text-sm text-muted mt-1">
            {isStudent
              ? "Browse topical past paper sets and chapter homework tasks for your enrolled cohorts, and submit your work."
              : "Browse topical past paper sets, chapter homework tasks, and student dropzones for your cohort."}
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
              <span>Add Classified Task</span>
            </button>
          </div>
        )}
      </div>

      {/* Search, Filter & Layout View Switcher */}
      {classifiedList.length > 0 && (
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
              placeholder="Search classified topic, paper code, or syllabus..."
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
                All ({classifiedList.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("classified")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "classified"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Classified HW ({classifiedList.filter((a) => a.type === "classified" || !a.type).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("pastpaper")}
                className={`h-full px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterTab === "pastpaper"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Past Papers ({classifiedList.filter((a) => a.type === "pastpaper").length})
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
                Active ({classifiedList.filter((a) => new Date() <= new Date(a.deadline)).length})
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
                Past Due ({classifiedList.filter((a) => new Date() > new Date(a.deadline)).length})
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
          <CatLoader size="lg" text="Loading classified pastpapers..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            onClick={fetchClassified}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : classifiedList.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <div className="w-16 h-16 rounded-3xl bg-secondary-light flex items-center justify-center mb-4 text-secondary shadow-xs">
            <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <h3 className="text-lg font-extrabold text-foreground tracking-tight">
            No Classified Sets Yet
          </h3>
          <p className="text-xs text-muted max-w-sm mt-1.5 leading-relaxed">
            {isStudent
              ? activeCohort
                ? `There are no classified topical sets or past papers for ${activeCohort.name} yet.`
                : "No classified sets or past papers assigned across your enrolled cohorts yet."
              : activeCohort
              ? `There are no classified topical sets for ${activeCohort.name}. Click below to add your first classified homework task.`
              : "No classified sets created across your cohorts. Click below to add your first task."}
          </p>
          {!isStudent && (
            <button
              onClick={() => setCreateModalOpen(true)}
              className="mt-5 px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              <span>Add Classified Task</span>
            </button>
          )}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-bold text-muted">No classified papers match your filter.</p>
        </div>
      ) : viewMode === "cards" ? (
        /* Grid Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const isDue = new Date() > new Date(item.deadline);
            const deadlineDate = new Date(item.deadline).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={item.id}
                className="bg-surface rounded-3xl border border-border/80 p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between group relative"
              >
                <div>
                  {/* Status & Cohort Header */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold tracking-wide uppercase">
                        {item.cohort_name || "General"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.type === "pastpaper"
                            ? "bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300"
                            : "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {item.type === "pastpaper" ? "Past Paper" : "Classified HW"}
                      </span>
                      {item.is_online === false && (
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
                      {isDue ? "Closed" : "Active"}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-base font-extrabold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                    {item.title}
                  </h3>

                  {item.description && (
                    <p className="text-xs text-muted mt-1 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}

                  {/* Meta Details */}
                  <div className="mt-4 pt-3 border-t border-border/60 grid grid-cols-2 gap-2 text-xs text-muted">
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted/70 tracking-wider">
                        Total Marks
                      </p>
                      <p className="font-extrabold text-foreground">{item.total_marks} pts</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted/70 tracking-wider">
                        Due Date
                      </p>
                      <p className="font-semibold text-foreground truncate">{deadlineDate}</p>
                    </div>
                  </div>

                  {/* Attached Resources (PDFs & Links) + Auto Question Paper + Worked Solutions */}
                  {((Array.isArray(item.resources) && item.resources.length > 0) ||
                    Boolean(item.paper_id)) && (
                    <div className="mt-3 pt-2.5 border-t border-border/50 flex flex-wrap gap-1.5">
                      {item.paper_id && (
                        <a
                          href={`/api/grading/papers/qp?paper_id=${encodeURIComponent(item.paper_id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[10px] font-bold text-foreground transition-colors"
                          title="View / Download Official Question Paper PDF"
                        >
                          <span className="text-rose-600">PDF</span>
                          <span>Question Paper</span>
                        </a>
                      )}
                      {item.paper_id && (!isStudent || isDue) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSolutionsTarget({
                              paperId: item.paper_id!,
                              title: item.title,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#26192e] hover:bg-[#3a2846] text-white text-[10px] font-bold transition-colors cursor-pointer"
                          title="View official worked-solution images"
                        >
                          <span className="text-amber-300">SOL</span>
                          <span>Worked Solutions</span>
                        </button>
                      )}
                      {Array.isArray(item.resources) &&
                        item.resources.map((res) => (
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
                    item.is_online === false ? (
                      <div className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-surface-hover border border-border text-muted text-xs font-bold select-none">
                        <span>In-Person Task &bull; No Online Upload</span>
                      </div>
                    ) : item.my_submission ? (
                      <div className="w-full flex items-center gap-2">
                        <div className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 text-xs font-bold select-none cursor-default">
                          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                          <span className="truncate">
                            {item.my_submission.submission_status === "GRADED" ||
                            item.my_submission.submission_status === "AI_GRADED"
                              ? `Submitted • Graded (${item.my_submission.total_marks_awarded ?? 0}/${item.my_submission.total_marks_available ?? item.total_marks})`
                              : "Submitted • Pending Grading"}
                          </span>
                        </div>
                        {!isDue && item.is_active && (
                          <Link
                            href={`/submit/${item.access_code}`}
                            className="px-3.5 py-2 rounded-full bg-surface hover:bg-background border border-border text-xs font-bold text-foreground transition-colors shrink-0"
                            title="Replace submitted PDF before due date"
                          >
                            Replace PDF
                          </Link>
                        )}
                      </div>
                    ) : !item.is_active ? (
                      <span className="w-full py-2 rounded-full bg-surface-hover border border-border text-muted text-xs font-bold text-center select-none cursor-not-allowed">
                        Dropzone Closed
                      </span>
                    ) : isDue && !item.allow_late ? (
                      <span className="w-full py-2 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-700 text-xs font-bold text-center select-none cursor-not-allowed">
                        Deadline Passed
                      </span>
                    ) : (
                      <Link
                        href={`/submit/${item.access_code}`}
                        className="w-full py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold text-center shadow-xs transition-all"
                      >
                        Submit &rarr;
                      </Link>
                    )
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        {item.is_online !== false ? (
                          <button
                            type="button"
                            onClick={() => handleCopyLink(item.access_code)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[11px] font-bold text-foreground transition-all cursor-pointer"
                            title="Copy Student Dropzone Link"
                          >
                            <span>{copiedCode === item.access_code ? "Copied!" : "Drop Link"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setOfflineUploadItem(item)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-bold text-amber-800 transition-all cursor-pointer"
                            title="Upload scanned offline student papers"
                          >
                            <span>Upload Scan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditModalItem(item)}
                          className="p-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-muted hover:text-foreground cursor-pointer"
                          title="Edit"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        {item.is_online !== false && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className="px-2 py-1.5 rounded-full bg-surface-hover hover:bg-muted-light border border-border text-[10px] font-bold text-muted hover:text-foreground cursor-pointer"
                            title={item.is_active ? "Close Dropzone" : "Reopen Dropzone"}
                          >
                            {item.is_active ? "Close" : "Reopen"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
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
                        onClick={() => setRosterModalItem(item)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary text-white text-[11px] font-bold shadow-xs hover:bg-[#1a1020] transition-all cursor-pointer"
                      >
                        <span>Submissions</span>
                        <span className="w-5 h-5 rounded-full bg-primary/20 text-primary text-[10px] font-extrabold flex items-center justify-center">
                          {item.submissions_count}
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
                  <th className="py-3.5 px-5">Topic / Paper Title</th>
                  <th className="py-3.5 px-4">Cohort</th>
                  <th className="py-3.5 px-4">Marks</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-4">Status</th>
                  {!isStudent && <th className="py-3.5 px-4">Drop Code</th>}
                  <th className="py-3.5 px-5 text-right">{isStudent ? "Submission" : "Submissions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredItems.map((item) => {
                  const isDue = new Date() > new Date(item.deadline);
                  const deadlineDate = new Date(item.deadline).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <tr key={item.id} className="hover:bg-surface-hover/30 transition-colors">
                      <td className="py-3.5 px-5 font-bold text-foreground">
                        {item.title}
                      </td>
                      <td className="py-3.5 px-4 text-muted">
                        <span className="px-2 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                          {item.cohort_name || "General"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-foreground">
                        {item.total_marks} pts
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
                          {isDue ? "Closed" : "Active"}
                        </span>
                      </td>
                      {!isStudent && (
                        <td className="py-3.5 px-4">
                          {item.is_online === false ? (
                            <span className="text-[11px] font-bold text-amber-700">In-Person</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCopyLink(item.access_code)}
                              className="font-mono text-[11px] font-bold text-primary hover:underline cursor-pointer"
                            >
                              {copiedCode === item.access_code ? "Copied!" : item.access_code}
                            </button>
                          )}
                        </td>
                      )}
                      <td className="py-3.5 px-5 text-right">
                        {isStudent ? (
                          item.is_online === false ? (
                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-surface-hover border border-border text-muted text-[11px] font-bold">
                              In-Person &bull; No Upload
                            </span>
                          ) : item.my_submission ? (
                            <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 text-[11px] font-bold select-none cursor-default">
                                {item.my_submission.submission_status === "GRADED" ||
                                item.my_submission.submission_status === "AI_GRADED"
                                  ? `Submitted (${item.my_submission.total_marks_awarded ?? 0}/${item.my_submission.total_marks_available ?? item.total_marks})`
                                  : "Submitted"}
                              </span>
                              {!isDue && item.is_active && (
                                <Link
                                  href={`/submit/${item.access_code}`}
                                  className="px-2.5 py-1 rounded-full bg-surface hover:bg-background border border-border text-[11px] font-bold text-foreground transition-colors"
                                >
                                  Replace PDF
                                </Link>
                              )}
                            </div>
                          ) : !item.is_active ? (
                            <span className="text-[11px] font-bold text-muted">Closed</span>
                          ) : isDue && !item.allow_late ? (
                            <span className="text-[11px] font-bold text-amber-700">Deadline Passed</span>
                          ) : (
                            <Link
                              href={`/submit/${item.access_code}`}
                              className="px-3 py-1 rounded-full bg-secondary text-white text-[11px] font-bold hover:bg-[#1a1020] transition-colors"
                            >
                              Submit &rarr;
                            </Link>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => setRosterModalItem(item)}
                            className="px-3 py-1 rounded-full bg-secondary text-white text-[11px] font-bold hover:bg-[#1a1020] transition-colors cursor-pointer"
                          >
                            {item.submissions_count} papers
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
            onSuccess={fetchClassified}
            mode="assignment"
          />

          <EditAssignmentModal
            isOpen={!!editModalItem}
            onClose={() => setEditModalItem(null)}
            onSuccess={fetchClassified}
            assignment={editModalItem}
          />

          {rosterModalItem && (
            <SubmissionRosterModal
              isOpen={!!rosterModalItem}
              onClose={() => {
                setRosterModalItem(null);
                fetchClassified();
              }}
              assignmentCode={rosterModalItem.access_code}
              assignmentTitle={rosterModalItem.title}
            />
          )}

          <OfflineScanUploadModal
            isOpen={!!offlineUploadItem}
            onClose={() => setOfflineUploadItem(null)}
            onSuccess={fetchClassified}
            assignment={offlineUploadItem}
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
        onConfirm={confirmDeleteItem}
        title="Delete Classified / Past Paper?"
        itemName={deleteTarget?.title}
        description="All student submissions, uploaded PDFs, and grading reports for this task will be permanently deleted."
        confirmLabel="Delete"
        isDeleting={isDeleting}
      />
    </div>
  );
}
