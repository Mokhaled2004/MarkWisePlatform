"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useCohort } from "@/lib/context/CohortContext";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { CatLoader } from "@/components/ui/CatLoader";

interface CreateCohortModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SESSION_SERIES_OPTIONS: DropdownOption[] = [
  { value: "May / June", label: "May / June" },
  { value: "Oct / Nov", label: "Oct / Nov" },
  { value: "Jan / Feb", label: "Jan / Feb" },
];

export function CreateCohortModal({ isOpen, onClose }: CreateCohortModalProps) {
  const { createCohort } = useCohort();
  const [name, setName] = useState("");
  const [subjectOptions, setSubjectOptions] = useState<DropdownOption[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [subjectCode, setSubjectCode] = useState("");
  const [sessionSeries, setSessionSeries] = useState(SESSION_SERIES_OPTIONS[0].value);
  const [examYear, setExamYear] = useState("2026");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync year on client mount without blocking Next.js prerender
  useEffect(() => {
    setExamYear(new Date().getFullYear().toString());
  }, []);

  // Fetch created subjects from DB whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingSubjects(true);
    fetch("/api/subjects", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: Array<{ code: string; name: string; board?: string }> = Array.isArray(
          data.subjects
        )
          ? data.subjects
          : [];
        const opts: DropdownOption[] = list.map((s) => ({
          value: s.code,
          label: s.board ? `${s.code} · ${s.name} (${s.board})` : `${s.code} · ${s.name}`,
        }));
        setSubjectOptions(opts);
        if (opts.length > 0) {
          setSubjectCode((prev) =>
            opts.some((o) => o.value === prev) ? prev : opts[0].value
          );
        } else {
          setSubjectCode("");
        }
      })
      .catch(() => {
        if (!cancelled) setSubjectOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSubjects(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleYearChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Only numbers, max 4 digits
    const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 4);
    setExamYear(digitsOnly);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please provide a cohort/class name.");
      return;
    }

    if (!subjectCode.trim()) {
      setError("Please select a subject (create/sync one in Admin Builder first if empty).");
      return;
    }

    if (!examYear || examYear.length !== 4) {
      setError("Please provide a valid 4-digit exam year (e.g. 2026).");
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      const formattedSession = `${sessionSeries} ${examYear}`;
      await createCohort({
        name: name.trim(),
        subject_code: subjectCode.trim(),
        session_term: formattedSession,
      });
      // Reset form
      setName("");
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create cohort.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="relative w-full max-w-lg bg-surface border border-border rounded-3xl p-6 sm:p-8 shadow-2xl z-50 space-y-6"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                  New Class
                </span>
                <h3 className="text-xl font-extrabold text-foreground mt-1">
                  Create Class Cohort
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  Organize students, generate unique join codes, and filter evaluations.
                </p>
              </div>

              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-background border border-border text-muted hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Error Notification */}
            {error && (
              <div className="p-3 rounded-2xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
                {error}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Cohort Name */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Cohort / Class Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Year 10-A IGCSE Mathematics"
                  className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                />
              </div>

              {/* Subject / Syllabus - GORGEOUS ROUNDED DROPDOWN */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Subject / Syllabus Code
                </label>
                <RoundedDropdown
                  value={subjectCode}
                  onChange={setSubjectCode}
                  options={subjectOptions}
                  placeholder={
                    loadingSubjects
                      ? "Loading subjects..."
                      : "No synced subjects found"
                  }
                />
              </div>

              {/* Session and Year - Separated */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Session */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-foreground">
                    Exam Session
                  </label>
                  <RoundedDropdown
                    value={sessionSeries}
                    onChange={setSessionSeries}
                    options={SESSION_SERIES_OPTIONS}
                  />
                </div>

                {/* Year */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-foreground">
                    Exam Year (4 digits)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={4}
                    value={examYear}
                    onChange={handleYearChange}
                    placeholder="e.g. 2026"
                    className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm font-mono placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/80">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-full bg-background border border-border text-xs font-bold text-muted hover:text-foreground transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-60 cursor-pointer flex items-center gap-2"
                >
                  {isLoading ? (
                    <>
                      <CatLoader inline size={18} />
                      <span>Creating Cohort...</span>
                    </>
                  ) : (
                    "Create Cohort & Activate"
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
