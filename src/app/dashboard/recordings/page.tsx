"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import {
  SessionCalendar,
  ClassSessionItem,
} from "@/components/recordings/SessionCalendar";
import {
  SessionModal,
  ChapterOptionItem,
} from "@/components/recordings/SessionModal";

type ViewMode = "calendar" | "list";
type StatusFilter = "ALL" | "SCHEDULED" | "RECORDED";

function formatDisplayDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function RecordingsPage() {
  const { isTeacher, role } = useAuth();
  const { activeCohort, activeCohortId } = useCohort();
  const { toast } = useToast();
  const isStudent = !isTeacher && role === "student";
  const subjectCode = activeCohort?.subject_code || "WST01";

  const [sessions, setSessions] = useState<ClassSessionItem[]>([]);
  const [chapters, setChapters] = useState<ChapterOptionItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("calendar");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [chapterFilter, setChapterFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ClassSessionItem | null>(null);
  const [defaultDate, setDefaultDate] = useState<string | undefined>(undefined);
  const [focusRecording, setFocusRecording] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ClassSessionItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const sesParams = new URLSearchParams();
      if (activeCohortId) sesParams.set("cohort_id", activeCohortId);
      sesParams.set("subject_code", subjectCode);

      const customChapUrl = activeCohortId
        ? `/api/syllabus/custom?subject_code=${encodeURIComponent(subjectCode)}&cohort_id=${encodeURIComponent(activeCohortId)}`
        : `/api/syllabus/custom?subject_code=${encodeURIComponent(subjectCode)}`;

      const [sesRes, customChapRes, officialRes] = await Promise.all([
        fetch(`/api/sessions?${sesParams.toString()}`, { headers }),
        fetch(customChapUrl, { headers }),
        fetch(`/api/syllabus?subject_code=${encodeURIComponent(subjectCode)}`, { headers }),
      ]);

      if (sesRes.ok) {
        const sesData = await sesRes.json();
        setSessions(Array.isArray(sesData.sessions) ? sesData.sessions : []);
      }

      // Load both teacher's custom chapters and official syllabus chapters
      const loadedChapters: ChapterOptionItem[] = [];
      if (customChapRes.ok) {
        const cData = await customChapRes.json();
        const customList = Array.isArray(cData.chapters) ? cData.chapters : [];
        for (const c of customList as Array<{ id: string; chapter_number: string; chapter_title: string }>) {
          loadedChapters.push({
            id: c.id,
            label: `${c.chapter_number} — ${c.chapter_title}`,
            source: "custom",
          });
        }
      }
      if (officialRes.ok) {
        const oData = await officialRes.json();
        const officialList = Array.isArray(oData.chapters) ? oData.chapters : [];
        for (const u of officialList as Array<{ id: string; chapterNumber: string; title: string }>) {
          loadedChapters.push({
            id: u.id,
            label: `${u.chapterNumber} — ${u.title}`,
            source: "official",
          });
        }
      }
      setChapters(loadedChapters);
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId, subjectCode]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/sessions?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to delete session");

      toast.info("Session Removed", deleteTarget.title);
      setDeleteTarget(null);
      fetchAll();
    } catch {
      toast.error("Delete Failed", "Could not delete this session.");
    } finally {
      setIsDeleting(false);
    }
  };

  const chapterDropdownOptions: DropdownOption[] = useMemo(
    () => [
      { value: "ALL", label: "All Chapters" },
      ...chapters.map((c) => ({ value: c.id, label: c.label })),
    ],
    [chapters]
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return sessions.filter((s) => {
      const isRec = (s.status || "").toUpperCase() === "RECORDED" || Boolean(s.recording_url);
      if (statusFilter === "SCHEDULED" && isRec) return false;
      if (statusFilter === "RECORDED" && !isRec) return false;
      if (chapterFilter !== "ALL" && s.chapter_id !== chapterFilter) return false;
      if (q) {
        const matchesTitle = s.title.toLowerCase().includes(q);
        const matchesChapter = (s.chapter_label || "").toLowerCase().includes(q);
        const matchesNotes = (s.notes || "").toLowerCase().includes(q);
        if (!matchesTitle && !matchesChapter && !matchesNotes) return false;
      }
      return true;
    });
  }, [sessions, statusFilter, chapterFilter, searchQuery]);

  const scheduledCount = sessions.filter(
    (s) => (s.status || "").toUpperCase() !== "RECORDED" && !s.recording_url
  ).length;
  const recordedCount = sessions.length - scheduledCount;

  const openCreateModal = (dateStr?: string) => {
    setEditingSession(null);
    setDefaultDate(dateStr);
    setFocusRecording(false);
    setModalOpen(true);
  };

  const openEditModal = (ses: ClassSessionItem, markRecorded = false) => {
    setEditingSession(ses);
    setDefaultDate(undefined);
    setFocusRecording(markRecorded);
    setModalOpen(true);
  };

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Live Classes &amp; Archive
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
              {subjectCode}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Sessions &amp; Recordings
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            {isStudent
              ? "View upcoming live online meetings and watch recorded class sessions for your enrolled cohorts."
              : "Schedule live online meetings mapped to your chapters, then convert them into recorded sessions once the class finishes."}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {!isStudent && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="h-10 px-4 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              + New Meeting
            </button>
          )}
        </div>
      </div>

      {/* Controls Bar: View Switcher + Status Filter + Chapter Filter + Search (uniform h-10 height) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Calendar vs List toggle */}
          <div className="inline-flex h-10 items-center p-1 rounded-full bg-surface border border-border shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`h-8 px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center ${
                viewMode === "calendar"
                  ? "bg-secondary text-white shadow-2xs"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Calendar View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`h-8 px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center ${
                viewMode === "list"
                  ? "bg-secondary text-white shadow-2xs"
                  : "text-muted hover:text-foreground"
              }`}
            >
              List View ({filteredSessions.length})
            </button>
          </div>

          {/* Status Filter */}
          <div className="inline-flex h-10 items-center p-1 rounded-full bg-surface border border-border shadow-2xs">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "SCHEDULED", label: "Meetings" },
                { id: "RECORDED", label: "Recorded" },
              ] as const
            ).map((item) => {
              const active = statusFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`h-8 px-3 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center ${
                    active
                      ? "bg-secondary text-white shadow-2xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          <div className="w-56">
            <RoundedDropdown
              value={chapterFilter}
              onChange={setChapterFilter}
              options={chapterDropdownOptions}
              placeholder="Filter by chapter..."
              className="[&>button]:h-10 [&>button]:py-0"
            />
          </div>

          <div className="relative w-full sm:w-64">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search title or chapter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden shadow-2xs"
            />
          </div>
        </div>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading sessions & recordings..." />
        </div>
      ) : (
        <div className="space-y-6">
          {viewMode === "calendar" && (
            <SessionCalendar
              sessions={filteredSessions}
              isTeacher={!isStudent}
              onSelectDate={isStudent ? undefined : (dateStr) => openCreateModal(dateStr)}
              onSelectSession={(ses) => {
                if (!isStudent) {
                  openEditModal(ses, false);
                } else {
                  const url = ses.recording_url || ses.meeting_url;
                  if (url) window.open(url, "_blank", "noopener,noreferrer");
                }
              }}
              onCreateNew={isStudent ? undefined : () => openCreateModal()}
            />
          )}

          {/* Sessions & Recordings List (always visible in List view, and quick list below Calendar) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                {statusFilter === "RECORDED"
                  ? "Recorded Sessions"
                  : statusFilter === "SCHEDULED"
                  ? "Upcoming Online Meetings"
                  : "All Sessions & Recordings"}{" "}
                ({filteredSessions.length})
              </h3>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 px-6 text-center bg-surface rounded-3xl border border-dashed border-border/80">
                <h3 className="text-base font-extrabold text-foreground">
                  No sessions found
                </h3>
                <p className="text-xs text-muted max-w-md mt-1">
                  {isStudent
                    ? "Your teacher hasn't scheduled or published any sessions matching this filter yet."
                    : "Click '+ New Meeting' or click any date on the calendar to schedule an online class linked to your chapters."}
                </p>
                {!isStudent && (
                  <button
                    type="button"
                    onClick={() => openCreateModal()}
                    className="mt-4 px-5 py-2 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
                  >
                    + Schedule First Meeting
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSessions.map((ses) => {
                  const isRecorded =
                    (ses.status || "").toUpperCase() === "RECORDED" ||
                    Boolean(ses.recording_url);

                  return (
                    <div
                      key={ses.id}
                      className="bg-surface rounded-3xl border border-border/80 p-5 shadow-2xs hover:border-primary/40 transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              isRecorded
                                ? "bg-[#ecfdf5] text-success border-[#a7f3d0]"
                                : "bg-primary-light text-primary-hover border-primary/25"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isRecorded ? "bg-success" : "bg-primary animate-pulse"
                              }`}
                            />
                            {isRecorded ? "Recorded Session" : "Scheduled Meeting"}
                          </span>

                          <span className="text-[11px] font-mono font-semibold text-muted">
                            {formatDisplayDate(ses.scheduled_date)} · {ses.start_time} (
                            {ses.duration_minutes}m)
                          </span>
                        </div>

                        <div>
                          <h4 className="text-base font-extrabold text-foreground">
                            {ses.title}
                          </h4>
                          {ses.chapter_label && (
                            <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-bold">
                              {ses.chapter_label}
                            </span>
                          )}
                        </div>

                        {ses.notes && (
                          <p className="text-xs text-muted bg-background/80 border border-border/60 rounded-2xl p-3 leading-relaxed">
                            {ses.notes}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          {isRecorded && ses.recording_url ? (
                            <a
                              href={ses.recording_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-1.5 rounded-full bg-success text-white text-xs font-bold hover:opacity-90 transition-opacity"
                            >
                              Watch Recording &rarr;
                            </a>
                          ) : ses.meeting_url ? (
                            <a
                              href={ses.meeting_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-1.5 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-bold transition-colors"
                            >
                              Join Meeting &rarr;
                            </a>
                          ) : (
                            <span className="text-[11px] text-muted">No link added yet</span>
                          )}

                          {!isStudent && !isRecorded && (
                            <button
                              type="button"
                              onClick={() => openEditModal(ses, true)}
                              className="px-3 py-1.5 rounded-full bg-[#ecfdf5] text-success border border-[#a7f3d0] text-[11px] font-bold hover:opacity-90 cursor-pointer"
                            >
                              + Add Recording
                            </button>
                          )}
                        </div>

                        {!isStudent && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(ses, false)}
                              className="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-bold text-foreground hover:border-secondary cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(ses)}
                              className="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-bold text-destructive hover:bg-destructive/10 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Teacher-Only Modals */}
      {!isStudent && (
        <>
          <SessionModal
            open={modalOpen}
            onClose={() => {
              setModalOpen(false);
              setEditingSession(null);
              setDefaultDate(undefined);
              setFocusRecording(false);
            }}
            subjectCode={subjectCode}
            cohortId={activeCohortId}
            chapters={chapters}
            editingSession={editingSession}
            defaultDate={defaultDate}
            focusRecording={focusRecording}
            onSaved={fetchAll}
          />

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleConfirmDelete}
            title="Delete Session?"
            description="This permanently removes this scheduled meeting or recorded session."
            itemLabel={deleteTarget?.title}
            confirmLabel="Delete Session"
            variant="danger"
            isLoading={isDeleting}
          />
        </>
      )}
    </div>
  );
}
