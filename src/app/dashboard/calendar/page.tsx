"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";
import {
  SessionCalendar,
  CalendarEventItem,
  CalendarEventKind,
  ClassSessionItem,
} from "@/components/recordings/SessionCalendar";

interface AssignmentRow {
  id: string;
  access_code: string;
  title: string;
  description?: string | null;
  type?: string | null;
  deadline?: string | null;
  scheduled_at?: string | null;
  subject_code?: string | null;
  cohort_name?: string | null;
  total_marks?: number | null;
  duration_minutes?: number | null;
  is_online?: boolean | null;
  allow_late?: boolean | null;
  question_map?: { covered_chapters?: string[] } | null;
  submissions_count?: number;
}

interface AnnouncementRow {
  id: string;
  title: string;
  message: string;
  priority: string;
  event_date?: string | null;
  event_time?: string | null;
}

type CalendarFilter = "all" | "sessions" | "exams" | "deadlines" | "announcements";

function toDateKey(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function toTimeLabel(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

export default function CalendarPage() {
  const { isTeacher, role } = useAuth();
  const { activeCohort, activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";
  const subjectCode = activeCohort?.subject_code || "WST01";

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [filter, setFilter] = useState<CalendarFilter>("all");
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchCalendarData = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const [sesRes, asgRes, annRes] = await Promise.all([
        fetch(`/api/sessions?${params.toString()}`, { headers }),
        fetch(`/api/assignments?${params.toString()}`, { headers }),
        fetch(`/api/announcements?${params.toString()}`, { headers }),
      ]);

      const merged: CalendarEventItem[] = [];

      if (sesRes.ok) {
        const sData = await sesRes.json();
        const sesList: ClassSessionItem[] = Array.isArray(sData.sessions) ? sData.sessions : [];
        for (const s of sesList) {
          const isRecorded =
            (s.status || "").toUpperCase() === "RECORDED" || Boolean(s.recording_url);
          merged.push({
            id: `ses-${s.id}`,
            title: s.title,
            date: s.scheduled_date,
            timeLabel: s.start_time,
            kind: isRecorded ? "recorded" : "meeting",
            subtitle: s.chapter_label || `${s.subject_code} Session`,
            href: isRecorded && s.recording_url
              ? s.recording_url
              : s.meeting_url || "/dashboard/recordings",
            raw: s,
          });
        }
      }

      if (asgRes.ok) {
        const aData = await asgRes.json();
        const asgList: AssignmentRow[] = Array.isArray(aData.assignments)
          ? aData.assignments
          : [];
        for (const a of asgList) {
          const t = (a.type || "").toLowerCase();
          const isExam = t === "exam" || t === "quiz";
          const dateStr = toDateKey(isExam ? a.scheduled_at || a.deadline : a.deadline);
          if (!dateStr) continue;

          const kind: CalendarEventKind = isExam ? "exam" : "deadline";
          merged.push({
            id: `asg-${a.id}`,
            title: a.title,
            date: dateStr,
            timeLabel: toTimeLabel(isExam ? a.scheduled_at || a.deadline : a.deadline),
            kind,
            subtitle: isExam
              ? `${t === "quiz" ? "Quiz" : "Mock Exam"} · Code ${a.access_code}`
              : `Assignment Deadline · Code ${a.access_code}`,
            href: isStudent
              ? `/submit/${encodeURIComponent(a.access_code)}`
              : isExam
              ? "/dashboard/exams"
              : "/dashboard/classified",
            raw: a,
          });
        }
      }

      if (annRes.ok) {
        const annData = await annRes.json();
        const annList: AnnouncementRow[] = Array.isArray(annData.announcements)
          ? annData.announcements
          : [];
        for (const ann of annList) {
          if (!ann.event_date) continue;
          merged.push({
            id: `ann-${ann.id}`,
            title: ann.title,
            date: ann.event_date,
            timeLabel: ann.event_time || undefined,
            kind: "announcement",
            subtitle: ann.message,
            href: "/dashboard/announcements",
            raw: ann,
          });
        }
      }

      setEvents(merged);
    } catch {
      // ignore transient errors
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId, isStudent]);

  useEffect(() => {
    fetchCalendarData();
  }, [fetchCalendarData]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (filter === "all") return true;
      if (filter === "sessions") return ev.kind === "meeting" || ev.kind === "recorded";
      if (filter === "exams") return ev.kind === "exam";
      if (filter === "announcements") return ev.kind === "announcement";
      return ev.kind === "deadline";
    });
  }, [events, filter]);

  const kindMeta = (kind: CalendarEventKind) => {
    if (kind === "recorded") {
      return {
        label: "Recorded Session",
        badge: "bg-[#ecfdf5] text-success border-[#a7f3d0]",
      };
    }
    if (kind === "exam") {
      return {
        label: "Exam / Quiz",
        badge: "bg-[#fff1f2] text-[#e11d48] border-[#fecdd3]",
      };
    }
    if (kind === "deadline") {
      return {
        label: "Assignment Deadline",
        badge: "bg-[#f0f9ff] text-[#0369a1] border-[#bae6fd]",
      };
    }
    if (kind === "announcement") {
      return {
        label: "Announcement / Reminder",
        badge: "bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe]",
      };
    }
    return {
      label: "Scheduled Meeting",
      badge: "bg-secondary-light text-secondary border-secondary/20",
    };
  };

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-secondary">
              Unified Schedule
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
              {subjectCode}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Academic Calendar
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            All live meetings, recorded classes, mock exams, quizzes, and assignment deadlines in one monthly view.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap sm:inline-flex sm:h-10 items-center gap-1 sm:gap-0 p-1.5 sm:p-1 rounded-2xl sm:rounded-full bg-surface border border-border shadow-2xs self-start lg:self-auto w-full sm:w-auto">
          {(
            [
              { id: "all", label: `All (${events.length})` },
              { id: "sessions", label: "Sessions" },
              { id: "exams", label: "Exams" },
              { id: "deadlines", label: "Deadlines" },
              { id: "announcements", label: "Reminders" },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`h-8 px-3 sm:px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center whitespace-nowrap ${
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

      {/* Calendar */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading academic calendar..." />
        </div>
      ) : (
        <SessionCalendar
          events={filteredEvents}
          isTeacher={!isStudent}
          showLegendAll
          onSelectEvent={(ev) => setSelectedEvent(ev)}
        />
      )}

      {/* Event Detail Modal */}
      <AnimatePresence>
        {selectedEvent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedEvent(null)}
              className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 w-full max-w-md rounded-3xl bg-surface border border-border p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      kindMeta(selectedEvent.kind).badge
                    }`}
                  >
                    {kindMeta(selectedEvent.kind).label}
                  </span>
                  <h3 className="text-lg font-extrabold text-foreground mt-2">
                    {selectedEvent.title}
                  </h3>
                  {selectedEvent.subtitle && (
                    <p className="text-xs text-muted mt-0.5">{selectedEvent.subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer shrink-0"
                >
                  &times;
                </button>
              </div>

              <div className="px-3.5 py-2.5 rounded-2xl bg-background border border-border/80 flex items-center justify-between text-xs">
                <span className="font-semibold text-muted">Scheduled</span>
                <span className="font-mono font-bold text-foreground">
                  {selectedEvent.date}
                  {selectedEvent.timeLabel ? ` · ${selectedEvent.timeLabel}` : ""}
                </span>
              </div>

              {(selectedEvent.kind === "exam" || selectedEvent.kind === "deadline") &&
                (() => {
                  const a = selectedEvent.raw as AssignmentRow;
                  const chapters = Array.isArray(a?.question_map?.covered_chapters)
                    ? a.question_map!.covered_chapters!
                    : [];
                  return (
                    <div className="space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        {a.cohort_name && (
                          <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                            <span className="text-[10px] font-bold uppercase text-muted block">Class / Subject</span>
                            <span className="font-bold text-foreground">
                              {a.cohort_name} · {a.subject_code || "—"}
                            </span>
                          </div>
                        )}
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block">Marks &amp; Duration</span>
                          <span className="font-bold text-foreground">
                            {a.total_marks ?? 100} pts
                            {a.duration_minutes ? ` · ${a.duration_minutes} min` : ""}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block">Submission Mode</span>
                          <span className="font-bold text-foreground">
                            {a.is_online === false ? "Offline (In-Person)" : "Online Upload"}
                          </span>
                        </div>
                        {!isStudent && (
                          <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                            <span className="text-[10px] font-bold uppercase text-muted block">Submissions</span>
                            <span className="font-bold text-foreground">
                              {a.submissions_count ?? 0} received
                            </span>
                          </div>
                        )}
                      </div>

                      {chapters.length > 0 && (
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70 space-y-1.5">
                          <span className="text-[10px] font-bold uppercase text-muted block">Chapters Covered</span>
                          <div className="flex flex-wrap gap-1.5">
                            {chapters.map((ch) => (
                              <span
                                key={ch}
                                className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold"
                              >
                                {ch}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {a.description && (
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block mb-0.5">Notes / Topics</span>
                          <p className="text-foreground leading-relaxed">{a.description}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

              {(selectedEvent.kind === "meeting" || selectedEvent.kind === "recorded") &&
                (() => {
                  const s = selectedEvent.raw as ClassSessionItem;
                  return (
                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block">Subject</span>
                          <span className="font-bold text-foreground">{s.subject_code || "—"}</span>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block">Duration</span>
                          <span className="font-bold text-foreground">{s.duration_minutes || 60} min</span>
                        </div>
                      </div>
                      {s.notes && (
                        <div className="p-2.5 rounded-2xl bg-background border border-border/70">
                          <span className="text-[10px] font-bold uppercase text-muted block mb-0.5">Session Notes</span>
                          <p className="text-foreground leading-relaxed">{s.notes}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border/70">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="px-4 py-2 rounded-full bg-background border border-border text-xs font-bold text-muted hover:text-foreground cursor-pointer"
                >
                  Close
                </button>
                {selectedEvent.href &&
                  (selectedEvent.href.startsWith("http") ? (
                    <a
                      href={selectedEvent.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold"
                    >
                      Open Link &rarr;
                    </a>
                  ) : (
                    <Link
                      href={selectedEvent.href}
                      className="px-5 py-2 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold"
                    >
                      Go to Section &rarr;
                    </Link>
                  ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
