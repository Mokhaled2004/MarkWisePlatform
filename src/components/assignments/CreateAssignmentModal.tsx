"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { ResourceAttachmentsEditor, ResourceItem } from "@/components/assignments/ResourceAttachmentsEditor";
import { useToast } from "@/lib/context/NotificationContext";

interface CreateAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  mode?: "exam" | "assignment";
}

export function CreateAssignmentModal({
  isOpen,
  onClose,
  onSuccess,
  mode = "exam",
}: CreateAssignmentModalProps) {
  const isExam = mode === "exam";
  const { cohorts, activeCohort } = useCohort();
  const { toast } = useToast();

  // If there's an activeCohort, preselect its ID; otherwise use the first cohort if available
  const [selectedCohortId, setSelectedCohortId] = useState<string>(
    activeCohort?.id || (cohorts.length > 0 ? cohorts[0].id : "")
  );

  // Subtype state
  const [subType, setSubType] = useState<"exam" | "quiz" | "classified" | "pastpaper">(
    mode === "exam" ? "exam" : "classified"
  );
  const [durationMinutes, setDurationMinutes] = useState<string>("90");
  const [isOnline, setIsOnline] = useState<boolean>(true);

  // Saved past papers from DB (only shown when subType === 'pastpaper')
  const [savedPapers, setSavedPapers] = useState<
    Array<{
      id: string;
      subject_code: string;
      subject_title?: string;
      paper_title?: string;
      paper_number?: number | string;
      session: string;
      year: number;
      total_marks: number;
    }>
  >([]);
  const [selectedPaperId, setSelectedPaperId] = useState<string>("");
  const [paperPickerOpen, setPaperPickerOpen] = useState(false);
  const [filterSessions, setFilterSessions] = useState<string[]>([]);
  const [filterYears, setFilterYears] = useState<number[]>([]);
  const [filterPapers, setFilterPapers] = useState<string[]>([]);
  const [loadingPapers, setLoadingPapers] = useState<boolean>(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [totalMarks, setTotalMarks] = useState("100");
  const [deadline, setDeadline] = useState("");
  const [allowLate, setAllowLate] = useState(true);
  const [resources, setResources] = useState<ResourceItem[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Optional Chapter Selection (for exam, quiz, classified — not pastpaper)
  const [chapterSource, setChapterSource] = useState<"custom" | "official">("custom");
  const [customChapters, setCustomChapters] = useState<Array<{ id: string; label: string; sub?: string }>>([]);
  const [officialChapters, setOfficialChapters] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);

  // Derived cohort currently chosen
  const currentCohort = cohorts.find((c) => c.id === (activeCohort ? activeCohort.id : selectedCohortId)) || activeCohort;

  // Load teacher custom chapters & official syllabus chapters for non-pastpaper tasks
  useEffect(() => {
    if (!isOpen || subType === "pastpaper") return;
    const subjectCode = currentCohort?.subject_code;
    if (!subjectCode) return;
    let cancelled = false;
    setLoadingChapters(true);
    const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const cohortQuery = currentCohort?.id ? `&cohort_id=${encodeURIComponent(currentCohort.id)}` : "";
    const unitQuery =
      Array.isArray(currentCohort?.unit_codes) && currentCohort.unit_codes.length > 0
        ? `&unit_codes=${encodeURIComponent(currentCohort.unit_codes.join(","))}`
        : "";
    Promise.all([
      fetch(`/api/syllabus/custom?subject_code=${encodeURIComponent(subjectCode)}${unitQuery}${cohortQuery}`, { headers })
        .then((r) => (r.ok ? r.json() : { chapters: [] }))
        .catch(() => ({ chapters: [] })),
      fetch(`/api/syllabus?subject_code=${encodeURIComponent(subjectCode)}${unitQuery}`)
        .then((r) => (r.ok ? r.json() : { chapters: [] }))
        .catch(() => ({ chapters: [] })),
    ])
      .then(([customData, officialData]) => {
        if (cancelled) return;
        const cList = (Array.isArray(customData.chapters) ? customData.chapters : []).map((c: any) => ({
          id: String(c.id),
          label: `${c.chapter_number}: ${c.chapter_title}`,
          sub: c.parent_unit_number ? `Mapped to ${c.parent_unit_number}` : undefined,
        }));
        const oList = (Array.isArray(officialData.chapters) ? officialData.chapters : []).map((c: any) => ({
          id: String(c.id),
          label: `${c.chapterNumber}: ${c.title}`,
        }));
        setCustomChapters(cList);
        setOfficialChapters(oList);
        if (cList.length === 0 && oList.length > 0) {
          setChapterSource("official");
        } else if (cList.length > 0) {
          setChapterSource("custom");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingChapters(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, subType, currentCohort?.subject_code, currentCohort?.id]);

  const toggleChapter = (label: string) => {
    setSelectedChapters((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  // Load saved past papers for the selected cohort's subject (and selected unit_codes, if any)
  const cohortUnitKey = Array.isArray(currentCohort?.unit_codes)
    ? currentCohort.unit_codes.join(",")
    : "";

  useEffect(() => {
    if (!isOpen || isExam || subType !== "pastpaper") return;
    const subjectCode = currentCohort?.subject_code || "";
    const unitQuery = cohortUnitKey
      ? `&unit_codes=${encodeURIComponent(cohortUnitKey)}`
      : "";
    let cancelled = false;
    setLoadingPapers(true);
    fetch(`/api/grading/papers?subject_code=${encodeURIComponent(subjectCode)}${unitQuery}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data.papers) ? data.papers : [];
        setSavedPapers(list);
        if (list.length === 0) {
          setSelectedPaperId("");
        }
      })
      .catch(() => {
        if (!cancelled) setSavedPapers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPapers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isExam, subType, currentCohort?.subject_code, cohortUnitKey]);

  const normalizeSessionBucket = (s?: string) => {
    const low = String(s || "").toLowerCase();
    if (low.includes("jan")) return "Jan";
    if (low.includes("feb") || low.includes("mar")) return "Mar";
    if (low.includes("oct") || low.includes("nov")) return "Oct/Nov";
    if (low.includes("may") || low.includes("jun")) return "May/June";
    return s || "Other";
  };

  const getPaperBucket = (p: any) =>
    String(p.unit_label || (p.paper_number ? `P${p.paper_number}` : "")).trim();

  const availablePaperBuckets = Array.from(
    new Set(savedPapers.map(getPaperBucket).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const availableSessions = Array.from(
    new Set(savedPapers.map((p: any) => normalizeSessionBucket(p.session)))
  );
  const availableYears = Array.from(
    new Set(savedPapers.map((p: any) => Number(p.year)).filter((y) => Number.isFinite(y) && y > 0))
  ).sort((a, b) => b - a);

  const filteredSavedPapers = savedPapers.filter((p: any) => {
    const paperOk =
      filterPapers.length === 0 || filterPapers.includes(getPaperBucket(p));
    const sessOk =
      filterSessions.length === 0 || filterSessions.includes(normalizeSessionBucket(p.session));
    const yrOk = filterYears.length === 0 || filterYears.includes(Number(p.year));
    return paperOk && sessOk && yrOk;
  });

  const savedPaperOptions: DropdownOption[] = filteredSavedPapers.map((p: any) => {
    const code = p.unit_code || p.subject_code;
    const unitOrPaper = p.unit_label || `Paper ${p.paper_number || 1}`;
    const varStr = p.variant ? ` · Variant ${p.variant}` : "";
    return {
      value: p.id,
      label:
        p.paper_title ||
        `${code} ${p.session} ${p.year} (${unitOrPaper}${varStr}) — ${p.total_marks} pts`,
    };
  });

  const selectedPaperOption = savedPapers
    .map((p: any) => {
      const code = p.unit_code || p.subject_code;
      const unitOrPaper = p.unit_label || `Paper ${p.paper_number || 1}`;
      const varStr = p.variant ? ` · Variant ${p.variant}` : "";
      return {
        value: p.id,
        label:
          p.paper_title ||
          `${code} ${p.session} ${p.year} (${unitOrPaper}${varStr}) — ${p.total_marks} pts`,
      };
    })
    .find((o) => o.value === selectedPaperId);

  const toggleSessionFilter = (sess: string) => {
    setFilterSessions((prev) =>
      prev.includes(sess) ? prev.filter((s) => s !== sess) : [...prev, sess]
    );
  };

  const toggleYearFilter = (yr: number) => {
    setFilterYears((prev) =>
      prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr]
    );
  };

  const togglePaperFilter = (paperBucket: string) => {
    setFilterPapers((prev) =>
      prev.includes(paperBucket)
        ? prev.filter((p) => p !== paperBucket)
        : [...prev, paperBucket]
    );
  };

  const handleSelectSavedPaper = (paperId: string) => {
    setSelectedPaperId(paperId);
    setPaperPickerOpen(false);
    const chosen: any = savedPapers.find((p) => p.id === paperId);
    if (chosen) {
      const code = chosen.unit_code || chosen.subject_code;
      const varStr = chosen.variant ? ` Variant ${chosen.variant}` : "";
      const displayTitle = `${code} (${chosen.session} ${chosen.year}${varStr})`;
      setTitle(displayTitle);
      if (chosen.total_marks) {
        setTotalMarks(String(chosen.total_marks));
      }
    }
  };

  const cohortDropdownOptions: DropdownOption[] = cohorts.map((c) => ({
    value: c.id,
    label: `${c.name} (${c.subject_code})`,
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cohortIdToUse = activeCohort?.id;

    if (!cohortIdToUse) {
      setError("No active cohort selected. Please activate a cohort from the Cohorts tab or Dashboard switcher first.");
      return;
    }

    if (!title.trim()) {
      setError("Please provide an assignment title.");
      return;
    }

    if (!deadline) {
      setError("Please specify a due date and time.");
      return;
    }

    setIsLoading(true);

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const finalDescription =
        description.trim() ||
        (subType !== "pastpaper" && selectedChapters.length > 0
          ? `Covers: ${selectedChapters.join(" · ")}`
          : undefined);

      const res = await fetch("/api/assignments", {
        method: "POST",
        headers,
        body: JSON.stringify({
          cohort_id: cohortIdToUse,
          title: title.trim(),
          description: finalDescription,
          total_marks: totalMarks ? parseInt(totalMarks, 10) : 100,
          deadline: new Date(deadline).toISOString(),
          allow_late: allowLate,
          type: subType,
          paper_id: !isExam && subType === "pastpaper" && selectedPaperId ? selectedPaperId : undefined,
          question_map:
            subType !== "pastpaper" && selectedChapters.length > 0
              ? { covered_chapters: selectedChapters, chapter_source: chapterSource }
              : undefined,
          duration_minutes: isExam && durationMinutes ? parseInt(durationMinutes, 10) : null,
          is_online: isOnline,
          resources,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create assignment");
      }

      // Reset form
      const createdTitle = title;
      setTitle("");
      setDescription("");
      setDeadline("");
      setTotalMarks("100");
      setSelectedPaperId("");
      setSelectedChapters([]);
      setResources([]);
      toast.success(
        isExam ? "Exam Scheduled" : "Task Published",
        isOnline ? `Dropzone live for ${createdTitle}` : `Offline task scheduled for ${createdTitle}`,
        { persist: true, link: isExam ? "/dashboard/exams" : "/dashboard/classified" }
      );
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "An unexpected error occurred.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-secondary/40 backdrop-blur-xs"
            onClick={onClose}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: "spring", duration: 0.35, bounce: 0.1 }}
            className="relative w-full max-w-lg bg-surface rounded-4xl border border-border/80 shadow-2xl p-7 z-10 max-h-[90vh] overflow-y-auto no-scrollbar"
          >
            {/* Close Button */}
            <button
              onClick={onClose}
              className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Header */}
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-wider mb-2">
                {isExam ? "Exam Scheduler" : "Classified & Pastpapers"}
              </span>
              <h2 className="text-xl font-extrabold text-foreground tracking-tight">
                {isExam ? "Schedule New Exam" : "Add Classified / Past Paper Task"}
              </h2>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                {isExam
                  ? "Configure exam parameters, total marks, and schedule the student submission dropzone."
                  : "Generate a student submission dropzone for topical pastpapers or homework."}
              </p>
            </div>

            {/* Cohort & Subject Display (Inherited directly) */}
            <div className="mb-5 p-4 rounded-3xl bg-secondary-light/60 border border-secondary/10 flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-secondary text-white flex items-center justify-center shrink-0 shadow-xs">
                <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-muted uppercase tracking-wider">
                  Target Class &amp; Subject
                </p>
                {activeCohort ? (
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-sm font-extrabold text-foreground truncate">
                      {activeCohort.name}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold">
                      {activeCohort.subject_code}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-destructive mt-0.5 font-medium">
                    No active cohort selected. Please activate a cohort from the Cohorts tab or Dashboard switcher first.
                  </p>
                )}
              </div>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="mb-4 p-3 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                {error}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Type Selector Segmented Controls */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  {isExam ? "Assessment Category" : "Task Type"}
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-surface-hover rounded-2xl border border-border">
                  {isExam ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSubType("exam")}
                        className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          subType === "exam"
                            ? "bg-secondary text-white shadow-xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        Mock Exam
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubType("quiz")}
                        className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          subType === "quiz"
                            ? "bg-secondary text-white shadow-xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        Quiz
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSubType("classified")}
                        className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          subType === "classified"
                            ? "bg-secondary text-white shadow-xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        Classified Homework
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubType("pastpaper")}
                        className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          subType === "pastpaper"
                            ? "bg-secondary text-white shadow-xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        Past Paper
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Saved Past Paper Selector (ONLY when Past Paper is selected) */}
              {!isExam && subType === "pastpaper" && (
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    Select Past Paper{" "}
                    <span className="text-muted font-normal">
                      (Matched to {currentCohort?.subject_code || "cohort subject"}
                      {cohortUnitKey ? ` · ${cohortUnitKey.split(",").join(", ")}` : ""})
                    </span>
                  </label>
                  {loadingPapers ? (
                    <div className="px-4 py-2.5 rounded-2xl bg-surface-hover border border-border flex items-center">
                      <CatLoader inline size="sm" text="Loading saved past papers..." />
                    </div>
                  ) : savedPapers.length > 0 ? (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setPaperPickerOpen((o) => !o)}
                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-hover border border-border text-sm font-bold text-foreground flex items-center justify-between gap-2 hover:border-primary/40 transition-colors cursor-pointer"
                      >
                        <span className={selectedPaperOption ? "truncate text-foreground" : "truncate text-muted font-medium"}>
                          {selectedPaperOption ? selectedPaperOption.label : "Choose past paper..."}
                        </span>
                        <svg
                          className={`w-4 h-4 text-muted shrink-0 transition-transform ${paperPickerOpen ? "rotate-180" : ""}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {paperPickerOpen && (
                        <div className="mt-2 rounded-2xl bg-surface border border-border shadow-xl p-3 space-y-2.5 z-30">
                          {/* Paper / Session / Year Filters inside the same container */}
                          <div className="space-y-2 pb-2.5 border-b border-border/70">
                            {availablePaperBuckets.length > 1 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted mr-1">
                                  Paper:
                                </span>
                                {availablePaperBuckets.map((pb) => {
                                  const checked = filterPapers.includes(pb);
                                  return (
                                    <label
                                      key={pb}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                                        checked
                                          ? "bg-secondary text-white border-secondary"
                                          : "bg-surface-hover text-foreground border-border hover:border-secondary/40"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => togglePaperFilter(pb)}
                                        className="accent-primary w-3 h-3"
                                      />
                                      <span>{pb}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                            {availableSessions.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted mr-1">
                                  Session:
                                </span>
                                {availableSessions.map((sess) => {
                                  const checked = filterSessions.includes(sess);
                                  return (
                                    <label
                                      key={sess}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                                        checked
                                          ? "bg-secondary text-white border-secondary"
                                          : "bg-surface-hover text-foreground border-border hover:border-secondary/40"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSessionFilter(sess)}
                                        className="accent-primary w-3 h-3"
                                      />
                                      <span>{sess}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                            {availableYears.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted mr-1">
                                  Year:
                                </span>
                                {availableYears.map((yr) => {
                                  const checked = filterYears.includes(yr);
                                  return (
                                    <label
                                      key={yr}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                                        checked
                                          ? "bg-primary text-white border-primary"
                                          : "bg-surface-hover text-foreground border-border hover:border-primary/40"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleYearFilter(yr)}
                                        className="accent-secondary w-3 h-3"
                                      />
                                      <span>{yr}</span>
                                    </label>
                                  );
                                })}
                                {(filterPapers.length > 0 || filterSessions.length > 0 || filterYears.length > 0) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFilterPapers([]);
                                      setFilterSessions([]);
                                      setFilterYears([]);
                                    }}
                                    className="ml-auto text-[10px] font-bold text-primary hover:underline cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Filtered Paper List */}
                          <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
                            {savedPaperOptions.length > 0 ? (
                              savedPaperOptions.map((opt) => {
                                const isSel = opt.value === selectedPaperId;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => handleSelectSavedPaper(opt.value)}
                                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                                      isSel
                                        ? "bg-secondary text-white"
                                        : "text-foreground hover:bg-surface-hover"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })
                            ) : (
                              <p className="text-xs text-muted text-center py-3">
                                No papers match the selected session/year filters.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 font-medium">
                      No ingested past papers found for {currentCohort?.subject_code || "this subject"}. You can still create it and map later in Grading Queue.
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  {isExam ? (subType === "quiz" ? "Quiz Title" : "Exam Title") : (subType === "pastpaper" ? "Past Paper Title" : "Classified Topic Title")} <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    isExam
                      ? subType === "quiz"
                        ? "e.g. Chapter 4 Trigonometry Pop Quiz"
                        : "e.g. Midterm Mock Exam - Paper 4 Extended"
                      : subType === "pastpaper"
                      ? "e.g. May/June 2024 Paper 42"
                      : "e.g. Vectors & Transformations - Classified Set"
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-background border border-border focus:border-primary focus:ring-2 focus:ring-primary/20 text-xs text-foreground placeholder:text-muted/60 transition-all outline-hidden"
                />
              </div>

              {subType !== "pastpaper" && (
                <div className="p-3.5 rounded-2xl bg-background border border-border/80 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-foreground">
                      Chapters Covered <span className="text-muted font-normal">(Optional)</span>
                    </label>
                    <div className="flex items-center gap-1 bg-surface p-0.5 rounded-full border border-border">
                      <button
                        type="button"
                        onClick={() => setChapterSource("custom")}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                          chapterSource === "custom"
                            ? "bg-secondary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        My Chapters ({customChapters.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setChapterSource("official")}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                          chapterSource === "official"
                            ? "bg-secondary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        Official Syllabus ({officialChapters.length})
                      </button>
                    </div>
                  </div>

                  {loadingChapters ? (
                    <div className="py-2 flex items-center gap-2 text-[11px] text-muted">
                      <CatLoader inline size="sm" text="Loading chapters..." />
                    </div>
                  ) : (chapterSource === "custom" ? customChapters : officialChapters).length === 0 ? (
                    <p className="text-[11px] text-muted">
                      {chapterSource === "custom"
                        ? "No custom chapters created yet. Switch to Official Syllabus or add custom chapters in Syllabus."
                        : "No official syllabus chapters synced for this subject yet."}
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto thin-scrollbar space-y-1.5 pr-1">
                      {(chapterSource === "custom" ? customChapters : officialChapters).map((ch) => {
                        const checked = selectedChapters.includes(ch.label);
                        return (
                          <label
                            key={ch.id}
                            className={`flex items-start gap-2.5 p-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              checked
                                ? "bg-primary/10 border-primary/40 text-foreground"
                                : "bg-surface border-border/70 text-foreground hover:bg-surface-hover"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleChapter(ch.label)}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-primary cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="font-semibold block leading-snug">{ch.label}</span>
                              {(ch as { sub?: string }).sub && (
                                <span className="text-[10px] text-muted">{(ch as { sub?: string }).sub}</span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Description &amp; Notes <span className="text-muted font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional instructions or topics covered (or just check chapters above)."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border focus:border-primary focus:ring-2 focus:ring-primary/20 text-xs text-foreground placeholder:text-muted/60 transition-all outline-hidden resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    {isExam ? "Scheduled Date & Time" : "Due Date & Time"} <span className="text-destructive">*</span>
                  </label>
                  <DateTimePicker
                    required
                    value={deadline}
                    onChange={(iso) => setDeadline(iso)}
                  />
                </div>

                {isExam ? (
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1.5">
                      Exam Duration
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="5"
                        max="360"
                        placeholder="Minutes"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border focus:border-secondary focus:ring-2 focus:ring-secondary/15 text-xs text-foreground transition-all outline-hidden"
                      />
                      <span className="text-xs text-muted font-bold shrink-0">min</span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1.5">
                      Total Marks
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="300"
                      value={totalMarks}
                      onChange={(e) => setTotalMarks(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border focus:border-secondary focus:ring-2 focus:ring-secondary/15 text-xs text-foreground transition-all outline-hidden"
                    />
                  </div>
                )}
              </div>

              {isExam && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1.5">
                      Total Marks
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="300"
                      value={totalMarks}
                      onChange={(e) => setTotalMarks(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border focus:border-secondary focus:ring-2 focus:ring-secondary/15 text-xs text-foreground transition-all outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1.5">
                      Quick Duration Presets
                    </label>
                    <div className="flex items-center gap-1">
                      {["30", "45", "60", "90", "120"].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setDurationMinutes(mins)}
                          className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                            durationMinutes === mins
                              ? "bg-secondary text-white"
                              : "bg-surface-hover text-muted hover:text-foreground border border-border"
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Submission Mode Segmented Control */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Submission Mode
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-surface-hover rounded-2xl border border-border">
                  <button
                    type="button"
                    onClick={() => setIsOnline(true)}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      isOnline
                        ? "bg-secondary text-white shadow-xs"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    Online (Upload Dropzone)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOnline(false)}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      !isOnline
                        ? "bg-secondary text-white shadow-xs"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    Offline (In-Person)
                  </button>
                </div>
              </div>

              {/* Late Submissions Toggle (Online Dropzone Only) */}
              {isOnline && (
                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-surface-hover border border-border/80">
                  <div>
                    <p className="text-xs font-bold text-foreground">Allow Late Submissions</p>
                    <p className="text-[11px] text-muted">Submissions after deadline will be marked as &quot;Late&quot;.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                    className="w-4 h-4 accent-primary rounded cursor-pointer"
                  />
                </div>
              )}

              {/* Optional PDFs & Links */}
              <ResourceAttachmentsEditor
                scope="assignments"
                ownerId={currentCohort?.id || "general"}
                resources={resources}
                onChange={setResources}
              />

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/60">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  className="px-5 py-2.5 rounded-full border border-border hover:bg-surface-hover text-xs font-bold text-muted hover:text-foreground transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-md hover:shadow-lg active:scale-95 transition-all flex items-center justify-center min-w-[150px] cursor-pointer"
                >
                  {isLoading ? (
                    <CatLoader inline size="sm" text="Saving..." />
                  ) : (
                    <span>{isExam ? "Schedule Exam →" : "Create & Get Link →"}</span>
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
