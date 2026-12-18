"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useCohort } from "@/lib/context/CohortContext";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { CatLoader } from "@/components/ui/CatLoader";

interface SubjectUnitOption {
  unit_code: string;
  short_label: string;
  name: string;
  papers_count: number;
}

interface GradingVariantOption {
  code: string;
  label: string;
  scale: string;
}

interface MainSubjectItem {
  code: string;
  name: string;
  board?: string;
  grading_variants?: GradingVariantOption[];
  units?: SubjectUnitOption[];
}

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
  const [subjectsList, setSubjectsList] = useState<MainSubjectItem[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [subjectCode, setSubjectCode] = useState("");
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [gradingScale, setGradingScale] = useState("A*-G");
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);
  const [subjectSearch, setSubjectSearch] = useState("");
  const subjectDropdownRef = useRef<HTMLDivElement>(null);
  const [sessionSeries, setSessionSeries] = useState(SESSION_SERIES_OPTIONS[0].value);
  const [examYear, setExamYear] = useState("2026");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync year on client mount without blocking Next.js prerender
  useEffect(() => {
    setExamYear(new Date().getFullYear().toString());
  }, []);

  // Close nested subject dropdown on outside click
  useEffect(() => {
    if (!subjectDropdownOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(e.target as Node)) {
        setSubjectDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [subjectDropdownOpen]);

  // Sync default grading scale when selected subject changes
  useEffect(() => {
    const active = subjectsList.find((s) => s.code === subjectCode);
    const variants = active?.grading_variants || [];
    if (variants.length > 0) {
      setGradingScale((prev) =>
        variants.some((v) => v.scale === prev) ? prev : variants[0].scale
      );
    } else {
      setGradingScale("A*-G");
    }
  }, [subjectCode, subjectsList]);

  // Fetch created subjects from DB whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingSubjects(true);
    fetch("/api/subjects", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: MainSubjectItem[] = Array.isArray(data.subjects) ? data.subjects : [];
        setSubjectsList(list);
        if (list.length > 0) {
          setSubjectCode((prev) =>
            list.some((s) => s.code === prev) ? prev : list[0].code
          );
        } else {
          setSubjectCode("");
        }
      })
      .catch(() => {
        if (!cancelled) setSubjectsList([]);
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
        unit_codes: selectedUnits,
        grading_scale: gradingScale,
        session_term: formattedSession,
      });
      // Reset form
      setName("");
      setSelectedUnits([]);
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

              {/* Nested Main Subject -> Units Dropdown */}
              <div className="space-y-1.5" ref={subjectDropdownRef}>
                <label className="block text-xs font-bold text-foreground">
                  Main Subject &amp; Units
                </label>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSubjectDropdownOpen((o) => !o)}
                    className="w-full px-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm flex items-center justify-between gap-2 focus:outline-none focus:border-secondary transition-all cursor-pointer text-left"
                  >
                    <span className="truncate">
                      {(() => {
                        if (loadingSubjects) return "Loading subjects...";
                        const active = subjectsList.find((s) => s.code === subjectCode);
                        if (!active) return "No synced subjects found";
                        const units = active.units || [];
                        if (units.length === 0) {
                          return active.board
                            ? `${active.code} · ${active.name} (${active.board})`
                            : `${active.code} · ${active.name}`;
                        }
                        if (selectedUnits.length === 0) {
                          const labels = units.map((u) => u.short_label).join(", ");
                          return `${active.code} · ${active.name} — All Units (${labels})`;
                        }
                        const chosenLabels = units
                          .filter((u) => selectedUnits.includes(u.unit_code))
                          .map((u) => u.short_label)
                          .join(" + ");
                        return `${active.code} · ${active.name} — ${chosenLabels}`;
                      })()}
                    </span>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`w-4 h-4 text-muted shrink-0 transition-transform ${
                        subjectDropdownOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {subjectDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-2 z-50 rounded-2xl bg-surface border border-border shadow-2xl p-2 space-y-2">
                      {/* Search / Filter Input */}
                      <div className="relative">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        >
                          <circle cx="11" cy="11" r="8" />
                          <path d="m21 21-4.3-4.3" />
                        </svg>
                        <input
                          type="text"
                          value={subjectSearch}
                          onChange={(e) => setSubjectSearch(e.target.value)}
                          placeholder="Search subject or unit (e.g. 0620, Chem, S1)..."
                          autoFocus
                          className="w-full pl-8 pr-7 py-2 rounded-xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:outline-none focus:border-secondary"
                        />
                        {subjectSearch && (
                          <button
                            type="button"
                            onClick={() => setSubjectSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted hover:text-foreground cursor-pointer"
                            aria-label="Clear search"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      {(() => {
                        const q = subjectSearch.trim().toLowerCase();
                        const filteredSubjects = subjectsList
                          .map((sub) => {
                            const units = sub.units || [];
                            const subMatches =
                              !q ||
                              sub.code.toLowerCase().includes(q) ||
                              sub.name.toLowerCase().includes(q) ||
                              (sub.board || "").toLowerCase().includes(q);
                            const matchingUnits = q
                              ? units.filter(
                                  (u) =>
                                    u.unit_code.toLowerCase().includes(q) ||
                                    u.short_label.toLowerCase().includes(q) ||
                                    u.name.toLowerCase().includes(q)
                                )
                              : [];
                            if (!subMatches && matchingUnits.length === 0) return null;
                            return { sub, matchingUnits };
                          })
                          .filter(Boolean) as Array<{
                          sub: MainSubjectItem;
                          matchingUnits: SubjectUnitOption[];
                        }>;

                        if (filteredSubjects.length === 0) {
                          return (
                            <div className="px-3 py-2 text-xs text-muted">
                              {subjectsList.length === 0
                                ? "No synced subjects found"
                                : `No subjects matching "${subjectSearch}"`}
                            </div>
                          );
                        }

                        return (
                          <div className="space-y-1">
                            {filteredSubjects.map(({ sub, matchingUnits }) => {
                              const units = sub.units || [];
                              const isSubjectSelected = subjectCode === sub.code;
                              const isParentAllSelected =
                                isSubjectSelected && selectedUnits.length === 0;

                              return (
                                <div key={sub.code} className="space-y-0.5">
                                  {/* Main Subject Row */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSubjectCode(sub.code);
                                      setSelectedUnits([]);
                                      setSubjectDropdownOpen(false);
                                      setSubjectSearch("");
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                      isSubjectSelected
                                        ? "bg-secondary text-white"
                                        : "hover:bg-background text-foreground"
                                    }`}
                                  >
                                    <span className="truncate">
                                      {sub.code} · {sub.name}
                                      {sub.board ? ` (${sub.board})` : ""}
                                    </span>
                                    <span className="flex items-center gap-1.5 shrink-0">
                                      {units.length > 0 && (
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                            isSubjectSelected
                                              ? "bg-white/20 text-white"
                                              : "bg-primary/10 text-primary"
                                          }`}
                                        >
                                          {isParentAllSelected
                                            ? `All (${units.length})`
                                            : `${units.length} units`}
                                        </span>
                                      )}
                                      {isSubjectSelected && (
                                        <svg
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2.5"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          className="w-3.5 h-3.5"
                                        >
                                          <path d="M20 6 9 17l-5-5" />
                                        </svg>
                                      )}
                                    </span>
                                  </button>

                                  {/* Show matching units inline only when searching */}
                                  {matchingUnits.map((u) => {
                                    const isUnitSelected =
                                      subjectCode === sub.code &&
                                      selectedUnits.length === 1 &&
                                      selectedUnits[0] === u.unit_code;
                                    return (
                                      <button
                                        key={u.unit_code}
                                        type="button"
                                        onClick={() => {
                                          setSubjectCode(sub.code);
                                          setSelectedUnits([u.unit_code]);
                                          setSubjectDropdownOpen(false);
                                          setSubjectSearch("");
                                        }}
                                        className={`w-full pl-7 pr-3 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                          isUnitSelected
                                            ? "bg-primary text-white font-bold"
                                            : "hover:bg-background text-foreground/85"
                                        }`}
                                      >
                                        <span className="flex items-center gap-2 truncate">
                                          <span className="opacity-50 font-mono">↳</span>
                                          <span className="font-bold">{u.short_label}</span>
                                          <span className="truncate opacity-80">
                                            · {u.name} ({u.unit_code})
                                          </span>
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>

              {/* Unit Selection (All Units, single unit, or multiple units) */}
              {(() => {
                const activeSub = subjectsList.find((s) => s.code === subjectCode);
                const units = activeSub?.units || [];
                if (units.length === 0) return null;
                const allSelected = selectedUnits.length === 0;
                const toggleUnit = (code: string) => {
                  setSelectedUnits((prev) =>
                    prev.includes(code)
                      ? prev.filter((u) => u !== code)
                      : [...prev, code]
                  );
                };
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-foreground">
                        Units Included
                      </label>
                      <span className="text-[11px] text-muted">
                        {allSelected
                          ? "All units under this subject"
                          : `${selectedUnits.length} unit${selectedUnits.length === 1 ? "" : "s"} selected`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedUnits([])}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                          allSelected
                            ? "bg-secondary text-white border-secondary"
                            : "bg-background text-muted border-border hover:text-foreground"
                        }`}
                      >
                        All Units
                      </button>
                      {units.map((u) => {
                        const isSelected = selectedUnits.includes(u.unit_code);
                        return (
                          <button
                            key={u.unit_code}
                            type="button"
                            onClick={() => toggleUnit(u.unit_code)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                              isSelected
                                ? "bg-primary text-white border-primary"
                                : "bg-background text-foreground border-border hover:border-primary/50"
                            }`}
                          >
                            <span>{u.short_label}</span>
                            <span className="opacity-75 font-normal">· {u.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const active = subjectsList.find((s) => s.code === subjectCode);
                const variants = active?.grading_variants || [];
                if (variants.length <= 1) return null;
                return (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-foreground">
                      Grading Scale
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {variants.map((v) => {
                        const isSelected = gradingScale === v.scale;
                        return (
                          <button
                            key={v.code}
                            type="button"
                            onClick={() => setGradingScale(v.scale)}
                            className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? "bg-secondary text-white border-secondary"
                                : "bg-background text-foreground border-border hover:border-secondary/50"
                            }`}
                          >
                            {v.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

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
