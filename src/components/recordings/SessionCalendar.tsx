"use client";

import { useEffect, useMemo, useState } from "react";

export interface ClassSessionItem {
  id: string;
  teacher_id: string;
  cohort_id?: string | null;
  subject_code: string;
  title: string;
  chapter_id?: string | null;
  chapter_label?: string | null;
  scheduled_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  duration_minutes: number;
  meeting_url?: string | null;
  recording_url?: string | null;
  status: "SCHEDULED" | "RECORDED" | string;
  notes?: string | null;
}

export type CalendarEventKind = "meeting" | "recorded" | "exam" | "deadline" | "announcement";

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  timeLabel?: string;
  kind: CalendarEventKind;
  subtitle?: string;
  href?: string;
  raw?: unknown;
}

interface SessionCalendarProps {
  sessions?: ClassSessionItem[];
  events?: CalendarEventItem[];
  isTeacher: boolean;
  onSelectDate?: (dateStr: string) => void;
  onSelectSession?: (session: ClassSessionItem) => void;
  onSelectEvent?: (event: CalendarEventItem) => void;
  onCreateNew?: () => void;
  showLegendAll?: boolean;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function SessionCalendar({
  sessions = [],
  events,
  isTeacher,
  onSelectDate,
  onSelectSession,
  onSelectEvent,
  onCreateNew,
  showLegendAll = false,
}: SessionCalendarProps) {
  const [todayKey, setTodayKey] = useState<string>("");
  const [cursor, setCursor] = useState<{ year: number; month: number }>({
    year: 2026,
    month: 10,
  });

  useEffect(() => {
    const now = new Date();
    setTodayKey(toDateKey(now));
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
  }, []);

  const year = cursor.year;
  const month = cursor.month;
  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const daysGrid = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay(); // 0=Sun..6=Sat
    const gridStart = new Date(year, month, 1 - startOffset);

    const cells: Array<{
      date: Date;
      dateKey: string;
      dayNum: number;
      inCurrentMonth: boolean;
    }> = [];

    // Always render 42 cells (6 weeks) for a uniform bento calendar
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      cells.push({
        date: d,
        dateKey: toDateKey(d),
        dayNum: d.getDate(),
        inCurrentMonth: d.getMonth() === month,
      });
    }
    return cells;
  }, [year, month]);

  const normalizedEvents = useMemo<CalendarEventItem[]>(() => {
    if (events) return events;
    return sessions.map((ses) => {
      const isRecorded =
        (ses.status || "").toUpperCase() === "RECORDED" || Boolean(ses.recording_url);
      return {
        id: ses.id,
        title: ses.title,
        date: ses.scheduled_date,
        timeLabel: ses.start_time,
        kind: isRecorded ? "recorded" : "meeting",
        raw: ses,
      };
    });
  }, [events, sessions]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of normalizedEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [normalizedEvents]);

  const goPrevMonth = () =>
    setCursor((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  const goNextMonth = () =>
    setCursor((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  const goToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
  };

  return (
    <div className="bg-surface rounded-3xl border border-border p-4 sm:p-6 shadow-xs space-y-4">
      {/* Calendar Top Toolbar (matching reference layout) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground">
            {monthLabel}
          </h2>
          <button
            type="button"
            onClick={goToday}
            className="px-3 py-1 rounded-full bg-background border border-border text-[11px] font-bold text-muted hover:text-foreground transition-colors cursor-pointer"
          >
            Today
          </button>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Legend */}
          <div className="hidden md:flex items-center gap-3 mr-2 text-[11px] font-semibold text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-secondary" />
              Meeting
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-success" />
              Recorded
            </span>
            {showLegendAll && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#e11d48]" />
                  Exam / Quiz
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#0284c7]" />
                  Deadline
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#7c3aed]" />
                  Reminder
                </span>
              </>
            )}
          </div>

          {/* Month Switcher Pill */}
          <div className="inline-flex items-center gap-2 px-2 py-1 rounded-2xl bg-background border border-border">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="w-7 h-7 rounded-xl flex items-center justify-center text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
            >
              &lsaquo;
            </button>
            <span className="text-xs font-bold text-foreground min-w-[110px] text-center">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="w-7 h-7 rounded-xl flex items-center justify-center text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
            >
              &rsaquo;
            </button>
          </div>

          {isTeacher && onCreateNew && (
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 rounded-2xl bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              + New Session
            </button>
          )}
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="text-center text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider py-1"
          >
            {day}
          </div>
        ))}
      </div>

      {/* 7x6 Rounded-Tile Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {daysGrid.map((cell) => {
          const dayEvents = eventsByDate.get(cell.dateKey) || [];
          const isToday = cell.dateKey === todayKey;
          const visible = dayEvents.slice(0, 3);
          const extraCount = dayEvents.length - visible.length;

          return (
            <div
              key={cell.dateKey}
              onClick={() => {
                if (isTeacher && onSelectDate) onSelectDate(cell.dateKey);
              }}
              className={`min-h-[54px] sm:min-h-[112px] rounded-xl sm:rounded-2xl p-1 sm:p-2 flex flex-col justify-between transition-all ${
                cell.inCurrentMonth
                  ? "bg-surface border border-border/80 hover:border-secondary/40"
                  : "bg-muted-light/50 border border-transparent text-muted/60"
              } ${isToday ? "ring-2 ring-secondary/30 border-secondary/45" : ""} ${
                isTeacher && onSelectDate ? "cursor-pointer" : ""
              }`}
            >
              {/* Day number + overflow count */}
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex items-center justify-center text-xs font-bold ${
                    isToday
                      ? "w-6 h-6 rounded-full bg-secondary text-white shadow-2xs"
                      : cell.inCurrentMonth
                      ? "text-foreground"
                      : "text-muted/60"
                  }`}
                >
                  {cell.dayNum}
                </span>

                {extraCount > 0 && (
                  <span className="hidden sm:inline text-[10px] font-bold text-muted">
                    +{extraCount} more
                  </span>
                )}
              </div>

              {/* Mobile compact dots (prevents clipped bars inside narrow 7-col cells) */}
              {dayEvents.length > 0 && (
                <div className="flex sm:hidden items-center justify-center gap-1 mt-1">
                  {dayEvents.slice(0, 3).map((ev) => {
                    const dotColor =
                      ev.kind === "recorded"
                        ? "bg-success"
                        : ev.kind === "exam"
                        ? "bg-[#e11d48]"
                        : ev.kind === "deadline"
                        ? "bg-[#0284c7]"
                        : ev.kind === "announcement"
                        ? "bg-[#7c3aed]"
                        : "bg-secondary";
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectEvent) {
                            onSelectEvent(ev);
                          } else if (onSelectSession && ev.raw) {
                            onSelectSession(ev.raw as ClassSessionItem);
                          }
                        }}
                        aria-label={ev.title}
                        className={`w-2 h-2 rounded-full ${dotColor}`}
                      />
                    );
                  })}
                  {dayEvents.length > 3 && (
                    <span className="text-[8px] font-extrabold text-muted">+{dayEvents.length - 3}</span>
                  )}
                </div>
              )}

              {/* Desktop Event pills */}
              <div className="hidden sm:block space-y-1 mt-1.5">
                {visible.map((ev) => {
                  const pillStyle =
                    ev.kind === "recorded"
                      ? "bg-[#ecfdf5] text-success border-[#a7f3d0]"
                      : ev.kind === "exam"
                      ? "bg-[#fff1f2] text-[#e11d48] border-[#fecdd3]"
                      : ev.kind === "deadline"
                      ? "bg-[#f0f9ff] text-[#0369a1] border-[#bae6fd]"
                      : ev.kind === "announcement"
                      ? "bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe]"
                      : "bg-secondary-light text-secondary border-secondary/20";

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectEvent) {
                          onSelectEvent(ev);
                        } else if (onSelectSession && ev.raw) {
                          onSelectSession(ev.raw as ClassSessionItem);
                        }
                      }}
                      title={`${ev.title}${ev.timeLabel ? ` (${ev.timeLabel})` : ""}`}
                      className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between gap-1.5 truncate border transition-transform hover:scale-[1.02] cursor-pointer ${pillStyle}`}
                    >
                      <span className="truncate">{ev.title}</span>
                      {ev.timeLabel && (
                        <span className="font-mono text-[9px] opacity-80 shrink-0">
                          {ev.timeLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
