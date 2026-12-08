"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface DateTimePickerProps {
  value: string; // ISO string or datetime-local format
  onChange: (isoValue: string) => void;
  required?: boolean;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const DAYS_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function TimeDropdown({
  value,
  options,
  onChange,
}: {
  value: number;
  options: number[];
  onChange: (val: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="flex items-center gap-1 bg-surface hover:bg-background border border-border rounded-xl px-2.5 py-1 text-xs font-bold text-foreground transition-colors cursor-pointer"
      >
        <span>{value.toString().padStart(2, "0")}</span>
        <svg
          className={`w-3 h-3 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute bottom-full left-0 mb-1.5 w-16 max-h-44 overflow-y-auto thin-scrollbar rounded-2xl bg-surface border border-border shadow-xl p-1 z-50">
          {options.map((opt) => {
            const active = opt === value;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-center py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-secondary text-white"
                    : "text-foreground hover:bg-surface-hover"
                }`}
              >
                {opt.toString().padStart(2, "0")}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DateTimePicker({ value, onChange, required }: DateTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse existing date or default to now + 7 days
  const initialDate = value ? new Date(value) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  
  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth());
  const [selectedDay, setSelectedDay] = useState<number>(initialDate.getDate());
  
  // Time states (12-hour format)
  const initialHours = initialDate.getHours();
  const [hour, setHour] = useState<number>(initialHours % 12 || 12);
  const [minute, setMinute] = useState<number>(Math.floor(initialDate.getMinutes() / 5) * 5);
  const [ampm, setAmpm] = useState<"AM" | "PM">(initialHours >= 12 ? "PM" : "AM");

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Construct and emit updated ISO string whenever selection changes
  const applyChange = (y: number, m: number, d: number, h: number, min: number, period: "AM" | "PM") => {
    let convertedHour = h % 12;
    if (period === "PM") convertedHour += 12;
    const dateObj = new Date(y, m, d, convertedHour, min, 0, 0);
    onChange(dateObj.toISOString());
  };

  const handleSelectDay = (day: number) => {
    setSelectedDay(day);
    applyChange(viewYear, viewMonth, day, hour, minute, ampm);
  };

  const handleHourSelect = (newHour: number) => {
    setHour(newHour);
    applyChange(viewYear, viewMonth, selectedDay, newHour, minute, ampm);
  };

  const handleMinuteSelect = (newMinute: number) => {
    setMinute(newMinute);
    applyChange(viewYear, viewMonth, selectedDay, hour, newMinute, ampm);
  };

  const handleAmpmSelect = (period: "AM" | "PM") => {
    setAmpm(period);
    applyChange(viewYear, viewMonth, selectedDay, hour, minute, period);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  // Calendar calculations
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();

  // Display text formatted nicely
  const displayFormatted = value
    ? new Date(value).toLocaleString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : "Select Due Date & Time";

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border hover:border-secondary/30 focus:border-secondary focus:ring-2 focus:ring-secondary/15 text-xs text-foreground flex items-center justify-between transition-all outline-hidden cursor-pointer"
      >
        <span className={value ? "text-foreground font-semibold" : "text-muted"}>
          {displayFormatted}
        </span>
        <svg className="w-4 h-4 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </button>

      {/* Hidden input for form required validation */}
      {required && (
        <input
          type="text"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
          tabIndex={-1}
        />
      )}

      {/* Custom Dropdown Calendar Popup */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.18 }}
            className="absolute left-0 top-full mt-2 z-50 w-[340px] bg-surface rounded-3xl border border-border shadow-2xl p-4 select-none"
          >
            {/* Calendar & Time Container */}
            <div className="space-y-4">
              
              {/* Month Navigation */}
              <div className="flex items-center justify-between pb-2 border-b border-border/60">
                <span className="text-xs font-extrabold text-foreground tracking-tight">
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="p-1.5 rounded-lg hover:bg-surface-hover text-muted hover:text-foreground transition-all cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="p-1.5 rounded-lg hover:bg-surface-hover text-muted hover:text-foreground transition-all cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Days Header */}
              <div className="grid grid-cols-7 gap-1 text-center">
                {DAYS_SHORT.map((d) => (
                  <span key={d} className="text-[10px] font-bold text-muted">
                    {d}
                  </span>
                ))}
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-1">
                {/* Empty spacer slots for first day offset */}
                {Array.from({ length: firstDayWeekday }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-7 w-7" />
                ))}

                {/* Day Buttons */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const isSelected = selectedDay === dayNum;

                  return (
                    <button
                      key={`day-${dayNum}`}
                      type="button"
                      onClick={() => handleSelectDay(dayNum)}
                      className={`h-7 w-7 rounded-xl text-xs font-semibold flex items-center justify-center transition-all cursor-pointer ${
                        isSelected
                          ? "bg-secondary text-white font-bold shadow-xs scale-105"
                          : "text-foreground hover:bg-surface-hover hover:text-secondary"
                      }`}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>

              {/* Time Selector Row (Eclipse Plum & Clean Surfaces - NO ORANGE) */}
              <div className="pt-3 border-t border-border/60">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-2">
                  Due Time
                </p>

                <div className="flex items-center justify-between gap-2 bg-surface-hover p-2.5 rounded-2xl border border-border/80">
                  {/* Hour Select */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted font-bold">Hr:</span>
                    <TimeDropdown
                      value={hour}
                      options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]}
                      onChange={handleHourSelect}
                    />
                  </div>

                  {/* Minute Select */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted font-bold">Min:</span>
                    <TimeDropdown
                      value={minute}
                      options={[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]}
                      onChange={handleMinuteSelect}
                    />
                  </div>

                  {/* AM / PM Segmented Control (Deep Velvet Plum #26192e - NO ORANGE) */}
                  <div className="flex items-center bg-background rounded-xl p-0.5 border border-border">
                    <button
                      type="button"
                      onClick={() => handleAmpmSelect("AM")}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                        ampm === "AM"
                          ? "bg-secondary text-white shadow-xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      AM
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAmpmSelect("PM")}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                        ampm === "PM"
                          ? "bg-secondary text-white shadow-xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      PM
                    </button>
                  </div>
                </div>
              </div>

              {/* Done Action */}
              <div className="pt-1 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-1.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-[11px] font-bold transition-all shadow-xs cursor-pointer"
                >
                  Done
                </button>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
