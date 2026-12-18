"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useCohort } from "@/lib/context/CohortContext";
import { useAuth } from "@/lib/context/AuthContext";

interface CohortSwitcherProps {
  onOpenCreateModal?: () => void;
  align?: "left" | "right";
}

export function CohortSwitcher({ onOpenCreateModal, align = "right" }: CohortSwitcherProps) {
  const { cohorts, activeCohort, activeCohortId, setActiveCohortId } = useCohort();
  const { isStudent } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const totalStudents = cohorts.reduce((acc, c) => acc + (c.students_count || 0), 0);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      {/* Sleek, Clean Single-Line Pill (NO awkward "SCOPE" text) */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-4 py-2 rounded-full bg-surface border border-border text-foreground hover:bg-background transition-all shadow-xs cursor-pointer text-xs font-bold group"
        aria-label="Switch Cohort"
      >
        <span
          className={`w-2 h-2 rounded-full transition-all shrink-0 ${
            activeCohort
              ? "bg-primary shadow-[0_0_8px_rgba(255,140,18,0.7)] animate-pulse"
              : "bg-secondary"
          }`}
        />
        <span className="truncate max-w-[150px]">
          {activeCohort ? activeCohort.name : "All Cohorts"}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-muted transition-transform ml-0.5 shrink-0 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className={`absolute ${align === "right" ? "left-0 md:left-auto md:right-0" : "left-0"} mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-3xl bg-surface border border-border shadow-xl z-50 p-2 overflow-hidden`}
          >
            <div className="px-3 py-2 border-b border-border/80 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Filter Platform By Class
              </span>
              <span className="text-[10px] font-bold text-muted font-mono">{cohorts.length} Classes</span>
            </div>

            {/* "All Cohorts" Global Option */}
            <button
              onClick={() => {
                setActiveCohortId(null);
                setIsOpen(false);
              }}
              className={`w-full flex items-center justify-between p-2.5 rounded-2xl text-left transition-colors cursor-pointer mt-1 ${
                activeCohortId === null
                  ? "bg-secondary text-white shadow-xs"
                  : "hover:bg-background text-foreground"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold ${
                    activeCohortId === null ? "bg-white/20 text-white" : "bg-secondary/10 text-secondary"
                  }`}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </div>
                <div>
                  <p className="text-xs font-bold leading-tight">All Cohorts</p>
                  <p className={`text-[10px] leading-tight mt-0.5 ${activeCohortId === null ? "text-white/80" : "text-muted"}`}>
                    {isStudent
                      ? `Combined view (${cohorts.length} ${cohorts.length === 1 ? "class" : "classes"})`
                      : `Combined view (${totalStudents} students)`}
                  </p>
                </div>
              </div>
              {activeCohortId === null && (
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>

            {/* Individual Cohort Options */}
            <div className="space-y-1 my-1 max-h-56 overflow-y-auto thin-scrollbar">
              {cohorts.map((cohort) => {
                const isActive = activeCohortId === cohort.id;
                return (
                  <button
                    key={cohort.id}
                    onClick={() => {
                      setActiveCohortId(cohort.id);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
                      isActive
                        ? "bg-secondary text-white shadow-xs"
                        : "hover:bg-background text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                          isActive ? "bg-primary text-white" : "bg-primary/10 text-primary"
                        }`}
                      >
                        {cohort.name.charAt(0)}
                      </div>
                      <div className="min-w-0 truncate">
                        <p className="text-xs font-bold truncate leading-tight">{cohort.name}</p>
                        <p className={`text-[10px] truncate leading-tight mt-0.5 ${isActive ? "text-white/80" : "text-muted"}`}>
                          {isStudent
                            ? `${cohort.subject_code} • ${cohort.session_term}`
                            : `${cohort.students_count} students • ${cohort.session_term}`}
                        </p>
                      </div>
                    </div>
                    {isActive && (
                      <svg className="w-4 h-4 text-white shrink-0 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Bottom: Join Cohort (Student) or Create New Cohort (Teacher) */}
            <div className="pt-2 border-t border-border/80">
              {isStudent ? (
                <Link
                  href="/dashboard/cohorts"
                  onClick={() => setIsOpen(false)}
                  className="w-full py-2 px-3 rounded-2xl bg-surface hover:bg-background border border-border text-xs font-bold text-foreground transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="text-primary font-black">+</span>
                  <span>Join Cohort with Code</span>
                </Link>
              ) : onOpenCreateModal ? (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onOpenCreateModal();
                  }}
                  className="w-full py-2 px-3 rounded-2xl bg-surface hover:bg-background border border-border text-xs font-bold text-foreground transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="text-primary font-black">+</span>
                  <span>Create New Class Cohort</span>
                </button>
              ) : (
                <Link
                  href="/dashboard/cohorts"
                  onClick={() => setIsOpen(false)}
                  className="w-full py-2 px-3 rounded-2xl bg-surface hover:bg-background border border-border text-xs font-bold text-foreground transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="text-primary font-black">+</span>
                  <span>Manage / Create Cohorts</span>
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
