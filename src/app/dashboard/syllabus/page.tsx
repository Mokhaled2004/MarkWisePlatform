"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  AddCustomChapterModal,
  CustomChapterItem,
} from "@/components/syllabus/AddCustomChapterModal";
import type { SyllabusChapterDetail } from "@/lib/syllabusData";

interface PaperPill {
  label: string;
  totalMarks: number;
  durationMinutes: number;
}

interface SubjectInfo {
  name: string;
  board: string;
  qualification: string;
  totalMarks: number;
  durationMinutes: number;
  paperPills?: PaperPill[];
  description: string;
}

type SyllabusTab = "custom" | "official";

export default function SyllabusPage() {
  const { isTeacher, role } = useAuth();
  const { activeCohort } = useCohort();
  const { toast } = useToast();
  const isStudent = !isTeacher && role === "student";
  const subjectCode = activeCohort?.subject_code || "WST01";

  const [activeTab, setActiveTab] = useState<SyllabusTab>("custom");
  const [subject, setSubject] = useState<SubjectInfo | null>(null);
  const [chapters, setChapters] = useState<SyllabusChapterDetail[]>([]);
  const [customChapters, setCustomChapters] = useState<CustomChapterItem[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCustomLoading, setIsCustomLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<CustomChapterItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomChapterItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchSyllabus = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const unitQuery =
        Array.isArray(activeCohort?.unit_codes) && activeCohort.unit_codes.length > 0
          ? `&unit_codes=${encodeURIComponent(activeCohort.unit_codes.join(","))}`
          : "";
      const res = await fetch(`/api/syllabus?subject_code=${encodeURIComponent(subjectCode)}${unitQuery}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load syllabus");

      setSubject(data.subject || null);
      const list: SyllabusChapterDetail[] = data.chapters || [];
      setChapters(list);
      if (list.length > 0) {
        setExpandedId((prev) => prev || list[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error loading syllabus");
    } finally {
      setIsLoading(false);
    }
  }, [subjectCode]);

  const fetchCustomChapters = useCallback(async () => {
    try {
      setIsCustomLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const cohortQuery = activeCohort?.id ? `&cohort_id=${encodeURIComponent(activeCohort.id)}` : "";
      const unitQuery =
        Array.isArray(activeCohort?.unit_codes) && activeCohort.unit_codes.length > 0
          ? `&unit_codes=${encodeURIComponent(activeCohort.unit_codes.join(","))}`
          : "";
      const res = await fetch(
        `/api/syllabus/custom?subject_code=${encodeURIComponent(subjectCode)}${unitQuery}${cohortQuery}`,
        { headers }
      );
      if (res.ok) {
        const data = await res.json();
        setCustomChapters(Array.isArray(data.chapters) ? data.chapters : []);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsCustomLoading(false);
    }
  }, [subjectCode, activeCohort?.id]);

  useEffect(() => {
    fetchSyllabus();
    fetchCustomChapters();
  }, [fetchSyllabus, fetchCustomChapters]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/syllabus/custom?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to delete chapter");
      toast.info(
        "Chapter Removed",
        `${deleteTarget.chapter_number}: ${deleteTarget.chapter_title}`
      );
      setDeleteTarget(null);
      fetchCustomChapters();
    } catch {
      toast.error("Delete Failed", "Could not remove this custom chapter.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredChapters = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return chapters;
    return chapters.filter(
      (c) =>
        c.chapterNumber.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.subtopics.some((s) => s.toLowerCase().includes(q)) ||
        (c.keywords || []).some((k) => k.toLowerCase().includes(q))
    );
  }, [chapters, searchQuery]);

  const filteredCustomChapters = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return customChapters;
    return customChapters.filter(
      (c) =>
        c.chapter_number.toLowerCase().includes(q) ||
        c.chapter_title.toLowerCase().includes(q) ||
        c.parent_unit_number.toLowerCase().includes(q) ||
        c.parent_unit_title.toLowerCase().includes(q) ||
        (c.notes || "").toLowerCase().includes(q) ||
        (Array.isArray(c.selected_topics) &&
          c.selected_topics.some((t) => t.toLowerCase().includes(q)))
    );
  }, [customChapters, searchQuery]);

  const totalHours = chapters.reduce((acc, c) => acc + (c.estimatedHours || 0), 0);

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Official Subject Reference
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
              {subjectCode}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {subject ? `${subjectCode} — ${subject.name}` : "Syllabus & Units"}
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            {subject?.description ||
              "Browse official syllabus units or organize your own custom chapter distribution mapped to official parent units."}
          </p>
        </div>

        {/* Header Actions + Quick Stats */}
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {subject && (
            <>
              {subject.paperPills && subject.paperPills.length > 0 ? (
                subject.paperPills.map((pill) => (
                  <div
                    key={pill.label}
                    className="h-10 px-4 rounded-full bg-surface border border-border text-xs flex items-center gap-1.5 shadow-2xs"
                  >
                    <span className="text-[10px] font-bold uppercase text-muted">
                      {pill.label}:
                    </span>
                    <span className="font-extrabold text-foreground">
                      {pill.totalMarks} marks · {pill.durationMinutes} min
                    </span>
                  </div>
                ))
              ) : (
                <div className="h-10 px-4 rounded-full bg-surface border border-border text-xs flex items-center gap-1.5 shadow-2xs">
                  <span className="text-[10px] font-bold uppercase text-muted">Exam:</span>
                  <span className="font-extrabold text-foreground">
                    {subject.totalMarks} marks · {subject.durationMinutes} min
                  </span>
                </div>
              )}
              {totalHours > 0 && (
                <div className="px-3.5 py-2 rounded-2xl bg-surface border border-border text-xs">
                  <p className="text-[10px] font-bold uppercase text-muted">Guided Hours</p>
                  <p className="font-extrabold text-foreground">{totalHours} hrs</p>
                </div>
              )}
            </>
          )}

          {!isStudent && (
            <button
              type="button"
              onClick={() => {
                setEditingChapter(null);
                setModalOpen(true);
              }}
              className="h-10 px-4 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              + Add Chapter
            </button>
          )}
        </div>
      </div>

      {/* Tabs + Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-stretch min-h-[48px] sm:h-11 p-1 rounded-full bg-surface border border-border self-start shadow-2xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab("custom")}
            className={`flex-1 sm:flex-initial min-h-[40px] py-2 sm:py-0 px-4 rounded-full text-xs font-bold transition-all cursor-pointer leading-snug ${
              activeTab === "custom"
                ? "bg-secondary text-white shadow-2xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            {isStudent ? "Teacher Chapters" : "My Chapter Distribution"} ({customChapters.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("official")}
            className={`flex-1 sm:flex-initial min-h-[40px] py-2 sm:py-0 px-4 rounded-full text-xs font-bold transition-all cursor-pointer leading-snug ${
              activeTab === "official"
                ? "bg-secondary text-white shadow-2xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            Official Syllabus ({chapters.length})
          </button>
        </div>

        <div className="relative max-w-md w-full">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            placeholder={
              activeTab === "custom"
                ? "Search custom chapter, parent unit, or topic..."
                : "Search unit, topic, or keyword..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden transition-all shadow-2xs"
          />
        </div>
      </div>

      {/* TAB 1: CUSTOM CHAPTER DISTRIBUTION (Read-only for students) */}
      {activeTab === "custom" ? (
        isCustomLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <CatLoader size="lg" text="Loading chapter distribution..." />
          </div>
        ) : filteredCustomChapters.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
            <div className="w-12 h-12 rounded-2xl bg-primary-light border border-primary/20 flex items-center justify-center text-primary mb-3">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <h3 className="text-lg font-extrabold text-foreground">
              {searchQuery
                ? "No matching custom chapters"
                : isStudent
                ? "No Teacher Chapters Published Yet"
                : "No Custom Chapters Yet"}
            </h3>
            <p className="text-xs text-muted max-w-md mt-1.5 leading-relaxed">
              {isStudent
                ? "Your teacher hasn't added a custom chapter breakdown for this subject yet. You can still browse the full official syllabus."
                : "Split official Edexcel units into your own note chapters (for example dividing Unit 1 into Chapter 1 and Chapter 2) and map each one to its real parent unit."}
            </p>
            <div className="flex items-center gap-3 mt-5 flex-wrap justify-center">
              {!isStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingChapter(null);
                    setModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  + Add First Chapter
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("official")}
                className="px-5 py-2.5 rounded-full bg-background border border-border hover:border-secondary text-xs font-bold text-foreground cursor-pointer"
              >
                Read Full Official Syllabus
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCustomChapters.map((item) => {
              const topics = Array.isArray(item.selected_topics) ? item.selected_topics : [];
              return (
                <div
                  key={item.id}
                  className="bg-surface rounded-3xl border border-border/80 p-5 shadow-2xs hover:border-primary/40 transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-secondary text-white text-[10px] font-extrabold uppercase tracking-wider">
                          {item.chapter_number}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-primary-light text-primary border border-primary/20 text-[10px] font-bold">
                          Parent: {item.parent_unit_number}
                        </span>
                      </div>

                      {!isStudent && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingChapter(item);
                              setModalOpen(true);
                            }}
                            className="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-bold text-foreground hover:border-secondary cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-bold text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <h2 className="text-base font-extrabold text-foreground">
                        {item.chapter_title}
                      </h2>
                      <p className="text-[11px] text-muted mt-0.5">
                        Mapped to{" "}
                        <span className="font-bold text-foreground">
                          {item.parent_unit_number} — {item.parent_unit_title}
                        </span>
                      </p>
                    </div>

                    {topics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {topics.map((t) => (
                          <span
                            key={t}
                            className="px-2.5 py-0.5 rounded-full bg-background border border-border text-[10px] font-semibold text-foreground"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.notes && (
                      <p className="text-xs text-muted bg-background/80 border border-border/60 rounded-2xl p-3 leading-relaxed">
                        {item.notes}
                      </p>
                    )}

                    {Array.isArray(item.resources) && item.resources.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.resources.map((res) => (
                          <a
                            key={res.id}
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background hover:bg-muted-light border border-border text-[10px] font-bold text-foreground transition-colors"
                            title={res.kind === "pdf" ? `View / Download ${res.title}` : `Open ${res.title}`}
                          >
                            <span className={res.kind === "pdf" ? "text-rose-600" : "text-primary"}>
                              {res.kind === "pdf" ? "PDF" : "LINK"}
                            </span>
                            <span className="truncate max-w-[140px]">{res.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-border/60 flex items-center justify-between text-[11px]">
                    <span className="text-muted font-semibold">
                      {topics.length > 0
                        ? `${topics.length} parent ${topics.length === 1 ? "topic" : "topics"} mapped`
                        : "Mapped to full parent unit"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedId(item.parent_unit_id);
                        setActiveTab("official");
                      }}
                      className="font-bold text-primary hover:underline cursor-pointer"
                    >
                      Inspect {item.parent_unit_number} &rarr;
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : /* TAB 2: OFFICIAL EDEXCEL SYLLABUS */
      isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading subject syllabus..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-center">
          <p className="text-sm font-bold text-destructive">{error}</p>
          <button
            type="button"
            onClick={fetchSyllabus}
            className="mt-3 px-4 py-1.5 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filteredChapters.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-surface rounded-4xl border border-dashed border-border/80">
          <h3 className="text-lg font-extrabold text-foreground">No Syllabus Units Found</h3>
          <p className="text-xs text-muted max-w-sm mt-1.5">
            No official units matched &quot;{subjectCode}&quot;.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredChapters.map((unit) => {
            const isOpen = expandedId === unit.id;

            return (
              <div
                key={unit.id}
                className="bg-surface rounded-3xl border border-border/80 shadow-2xs overflow-hidden transition-all"
              >
                {/* Unit Header */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : unit.id)}
                  className="w-full p-5 sm:p-6 flex items-start sm:items-center justify-between gap-4 text-left hover:bg-surface-hover/40 transition-colors cursor-pointer"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary text-white text-[10px] font-extrabold uppercase tracking-wider">
                        {unit.chapterNumber}
                      </span>
                      {unit.estimatedHours && (
                        <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                          {unit.estimatedHours} hrs
                        </span>
                      )}
                      {unit.subtopics.length > 0 && (
                        <span className="text-[11px] font-semibold text-muted">
                          {unit.subtopics.length} topics
                        </span>
                      )}
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                      {unit.title}
                    </h2>
                    <p className="text-xs text-muted leading-relaxed line-clamp-2">
                      {unit.description}
                    </p>
                  </div>

                  <span
                    className={`w-9 h-9 rounded-full border border-border flex items-center justify-center shrink-0 transition-transform ${
                      isOpen ? "rotate-180 bg-secondary text-white border-secondary" : "bg-surface-hover text-muted"
                    }`}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </span>
                </button>

                {/* Expanded Unit Details with Framer Motion */}
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-border/60 space-y-5 bg-background/40">
                        {/* Sub-units */}
                        {unit.subUnits && unit.subUnits.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                            {unit.subUnits.map((su) => (
                              <div
                                key={su.code}
                                className="p-4 rounded-2xl bg-surface border border-border/80 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="px-2 py-0.5 rounded-lg bg-secondary-light text-secondary text-[10px] font-extrabold">
                                    Sub-unit {su.code}
                                  </span>
                                  {su.specRefs.length > 0 && (
                                    <span className="text-[10px] font-bold text-muted">
                                      Spec {su.specRefs.join(", ")}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-extrabold text-foreground">{su.title}</p>
                                <ul className="space-y-1 text-[11px] text-muted list-disc pl-4">
                                  {su.objectives.map((obj, i) => (
                                    <li key={i}>{obj}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Topics & Learning Objectives */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {unit.subtopics.length > 0 && (
                            <div className="p-4 rounded-2xl bg-surface border border-border/80">
                              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-muted mb-2">
                                Covered Topics
                              </h3>
                              <ul className="space-y-1.5 text-xs text-foreground/90 list-disc pl-4">
                                {unit.subtopics.map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {unit.learningObjectives && unit.learningObjectives.length > 0 && (
                            <div className="p-4 rounded-2xl bg-surface border border-border/80">
                              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-muted mb-2">
                                Learning Objectives
                              </h3>
                              <ul className="space-y-1.5 text-xs text-foreground/90 list-disc pl-4">
                                {unit.learningObjectives.map((obj, i) => (
                                  <li key={i}>{obj}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {/* Teaching Notes & Examiner Tips */}
                        {((unit.teachingNotes && unit.teachingNotes.length > 0) ||
                          (unit.examinerTips && unit.examinerTips.length > 0)) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {unit.teachingNotes && unit.teachingNotes.length > 0 && (
                              <div className="p-4 rounded-2xl bg-secondary-light/60 border border-secondary/10">
                                <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-secondary mb-2">
                                  Teaching Notes
                                </h3>
                                <ul className="space-y-1.5 text-xs text-foreground/90 list-disc pl-4">
                                  {unit.teachingNotes.map((n, i) => (
                                    <li key={i}>{n}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {unit.examinerTips && unit.examinerTips.length > 0 && (
                              <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20">
                                <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-primary mb-2">
                                  Examiner Tips &amp; Common Pitfalls
                                </h3>
                                <ul className="space-y-1.5 text-xs text-foreground/90 list-disc pl-4">
                                  {unit.examinerTips.map((tip, i) => (
                                    <li key={i}>{tip}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Spec References & Keywords */}
                        {unit.keywords && unit.keywords.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted mr-1">
                              Keywords:
                            </span>
                            {unit.keywords.map((kw, i) => (
                              <span
                                key={i}
                                className="px-2.5 py-0.5 rounded-full bg-surface border border-border text-[10px] font-semibold text-muted"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {/* Teacher-Only Modals */}
      {!isStudent && (
        <>
          <AddCustomChapterModal
            open={modalOpen}
            onClose={() => {
              setModalOpen(false);
              setEditingChapter(null);
            }}
            subjectCode={
              Array.isArray(activeCohort?.unit_codes) && activeCohort.unit_codes.length === 1
                ? activeCohort.unit_codes[0]
                : subjectCode
            }
            officialUnits={chapters}
            editingChapter={editingChapter}
            defaultChapterNumber={customChapters.length + 1}
            onSaved={fetchCustomChapters}
          />

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleConfirmDelete}
            title="Delete Custom Chapter?"
            description="This removes the custom chapter from your distribution. The official Edexcel parent unit remains untouched."
            itemLabel={
              deleteTarget
                ? `${deleteTarget.chapter_number} — ${deleteTarget.chapter_title}`
                : undefined
            }
            confirmLabel="Delete Chapter"
            variant="danger"
            isLoading={isDeleting}
          />
        </>
      )}
    </div>
  );
}
