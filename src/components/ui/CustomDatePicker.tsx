"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface CustomDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  placeholder?: string;
  openDirection?: "auto" | "up" | "down";
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAYS_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseDateStr(val: string): Date {
  if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const [y, m, d] = val.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(2026, 0, 1);
}

function formatDateStr(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function CustomDatePicker({
  value,
  onChange,
  placeholder = "Select date",
  openDirection = "auto",
}: CustomDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpwards, setOpenUpwards] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const parsed = parseDateStr(value);
  const [viewYear, setViewYear] = useState(parsed.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed.getMonth());
  const [todayStr, setTodayStr] = useState("");

  useEffect(() => {
    const now = new Date();
    const tStr = formatDateStr(now.getFullYear(), now.getMonth(), now.getDate());
    setTodayStr(tStr);
    if (!value) {
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
    }
  }, [value]);

  useEffect(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const p = parseDateStr(value);
      setViewYear(p.getFullYear());
      setViewMonth(p.getMonth());
    }
  }, [value]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const displayLabel = value
    ? parseDateStr(value).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : placeholder;

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          if (!isOpen && containerRef.current) {
            if (openDirection === "up") {
              setOpenUpwards(true);
            } else if (openDirection === "down") {
              setOpenUpwards(false);
            } else {
              const rect = containerRef.current.getBoundingClientRect();
              setOpenUpwards(window.innerHeight - rect.bottom < 340);
            }
          }
          setIsOpen((o) => !o);
        }}
        className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border hover:border-secondary/40 focus:border-secondary text-xs text-foreground flex items-center justify-between gap-2 transition-all outline-hidden cursor-pointer"
      >
        <span className={value ? "font-semibold text-foreground" : "text-muted"}>
          {displayLabel}
        </span>
        <svg className="w-4 h-4 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: openUpwards ? -6 : 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: openUpwards ? -6 : 6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className={`absolute left-0 z-50 w-72 rounded-3xl bg-surface border border-border p-4 shadow-xl ${
              openUpwards ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]"
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="w-7 h-7 rounded-xl bg-background border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer"
              >
                &lsaquo;
              </button>
              <span className="text-xs font-extrabold text-foreground">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="w-7 h-7 rounded-xl bg-background border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer"
              >
                &rsaquo;
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1">
              {DAYS_SHORT.map((d) => (
                <div key={d} className="text-center text-[10px] font-bold text-muted py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDayWeekday }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const key = formatDateStr(viewYear, viewMonth, day);
                const isSelected = key === value;
                const isToday = key === todayStr;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onChange(key);
                      setIsOpen(false);
                    }}
                    className={`h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-secondary text-white shadow-2xs"
                        : isToday
                        ? "bg-primary-light text-primary border border-primary/30"
                        : "text-foreground hover:bg-background"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 mt-3 border-t border-border/70">
              <button
                type="button"
                onClick={() => {
                  onChange(todayStr);
                  setIsOpen(false);
                }}
                className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] font-bold text-muted hover:text-foreground cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
