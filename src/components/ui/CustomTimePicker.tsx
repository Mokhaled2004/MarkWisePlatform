"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface CustomTimePickerProps {
  value: string; // HH:MM (24-hour)
  onChange: (timeStr: string) => void;
  openDirection?: "auto" | "up" | "down";
}

function parseTime(val: string): { hour12: number; minute: number; period: "AM" | "PM" } {
  const parts = (val || "16:00").split(":");
  const h24 = parseInt(parts[0] || "16", 10);
  const m = parseInt(parts[1] || "0", 10);
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 || 12;
  return { hour12, minute: Number.isNaN(m) ? 0 : m, period };
}

function to24Hour(hour12: number, minute: number, period: "AM" | "PM"): string {
  let h = hour12 % 12;
  if (period === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function CustomTimePicker({
  value,
  onChange,
  openDirection = "auto",
}: CustomTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpwards, setOpenUpwards] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { hour12, minute, period } = parseTime(value);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const displayLabel = `${String(hour12).padStart(2, "0")}:${String(minute).padStart(
    2,
    "0"
  )} ${period}`;

  const hours = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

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
              setOpenUpwards(window.innerHeight - rect.bottom < 320);
            }
          }
          setIsOpen((o) => !o);
        }}
        className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border hover:border-secondary/40 focus:border-secondary text-xs font-semibold text-foreground flex items-center justify-between gap-2 transition-all outline-hidden cursor-pointer"
      >
        <span className="tabular-nums">{displayLabel}</span>
        <svg className="w-4 h-4 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: openUpwards ? -6 : 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: openUpwards ? -6 : 6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className={`absolute left-0 z-50 w-64 rounded-3xl bg-surface border border-border p-4 shadow-xl space-y-3 ${
              openUpwards ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]"
            }`}
          >
            {/* AM / PM Switch */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-background border border-border">
              {(["AM", "PM"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onChange(to24Hour(hour12, minute, p))}
                  className={`py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    period === p
                      ? "bg-secondary text-white shadow-2xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Hour & Minute Columns */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-[10px] font-bold uppercase text-muted block mb-1.5 px-1">
                  Hour
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {hours.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => onChange(to24Hour(h, minute, period))}
                      className={`py-1.5 rounded-xl text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                        hour12 === h
                          ? "bg-secondary text-white"
                          : "bg-background text-foreground hover:bg-muted-light"
                      }`}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase text-muted block mb-1.5 px-1">
                  Minute
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {minutes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange(to24Hour(hour12, m, period))}
                      className={`py-1.5 rounded-xl text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                        minute === m
                          ? "bg-primary text-white"
                          : "bg-background text-foreground hover:bg-muted-light"
                      }`}
                    >
                      {String(m).padStart(2, "0")}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-border/70">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] font-bold text-secondary hover:underline cursor-pointer"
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
