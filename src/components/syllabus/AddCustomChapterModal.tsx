"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { useToast } from "@/lib/context/NotificationContext";
import { ResourceAttachmentsEditor, ResourceItem } from "@/components/assignments/ResourceAttachmentsEditor";
import type { SyllabusChapterDetail } from "@/lib/syllabusData";

export interface CustomChapterItem {
  id: string;
  teacher_id: string;
  subject_code: string;
  chapter_number: string;
  chapter_title: string;
  parent_unit_id: string;
  parent_unit_number: string;
  parent_unit_title: string;
  selected_topics: string[];
  resources?: ResourceItem[];
  notes?: string | null;
  order_index: number;
  created_at?: string;
}

interface AddCustomChapterModalProps {
  open: boolean;
  onClose: () => void;
  subjectCode: string;
  officialUnits: SyllabusChapterDetail[];
  editingChapter?: CustomChapterItem | null;
  defaultChapterNumber?: number;
  onSaved: () => void;
}

export function AddCustomChapterModal({
  open,
  onClose,
  subjectCode,
  officialUnits,
  editingChapter,
  defaultChapterNumber = 1,
  onSaved,
}: AddCustomChapterModalProps) {
  const { toast } = useToast();

  const [chapterNum, setChapterNum] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");
  const [parentUnitId, setParentUnitId] = useState("");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingChapter) {
      const numericMatch = editingChapter.chapter_number.match(/\d+/);
      setChapterNum(numericMatch ? numericMatch[0] : editingChapter.chapter_number);
      setChapterTitle(editingChapter.chapter_title);
      setParentUnitId(editingChapter.parent_unit_id);
      setSelectedTopics(Array.isArray(editingChapter.selected_topics) ? editingChapter.selected_topics : []);
      setResources(Array.isArray(editingChapter.resources) ? editingChapter.resources : []);
      setNotes(editingChapter.notes || "");
    } else {
      setChapterNum(String(defaultChapterNumber));
      setChapterTitle("");
      setParentUnitId(officialUnits[0]?.id || "");
      setSelectedTopics([]);
      setResources([]);
      setNotes("");
    }
    setFormError(null);
  }, [open, editingChapter, officialUnits, defaultChapterNumber]);

  const parentOptions: DropdownOption[] = useMemo(
    () =>
      officialUnits.map((u) => ({
        value: u.id,
        label: `${u.chapterNumber} — ${u.title}${
          u.subtopics.length > 0 ? ` (${u.subtopics.length} topics)` : ""
        }`,
      })),
    [officialUnits]
  );

  const selectedParentUnit = useMemo(
    () => officialUnits.find((u) => u.id === parentUnitId) || null,
    [officialUnits, parentUnitId]
  );

  const handleParentChange = (nextId: string) => {
    setParentUnitId(nextId);
    // Reset topic tags when switching parent unit so stale topics from another unit aren't kept
    setSelectedTopics([]);
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedNum = parseInt(chapterNum.trim(), 10);
    if (!chapterNum.trim() || Number.isNaN(parsedNum) || parsedNum < 1) {
      setFormError("Please enter a valid chapter number (1 or higher).");
      return;
    }
    if (!chapterTitle.trim()) {
      setFormError("Please enter a chapter title.");
      return;
    }
    if (!selectedParentUnit) {
      setFormError("You must map this chapter to an official parent unit.");
      return;
    }

    const formattedChapterNumber = `Chapter ${parsedNum}`;

    try {
      setIsSaving(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const payload = {
        ...(editingChapter ? { id: editingChapter.id } : {}),
        subject_code: subjectCode,
        chapter_number: formattedChapterNumber,
        chapter_title: chapterTitle.trim(),
        parent_unit_id: selectedParentUnit.id,
        parent_unit_number: selectedParentUnit.chapterNumber,
        parent_unit_title: selectedParentUnit.title,
        selected_topics: selectedTopics,
        resources,
        notes: notes.trim() || null,
      };

      const res = await fetch("/api/syllabus/custom", {
        method: editingChapter ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save custom chapter.");
      }

      toast.success(
        editingChapter ? "Chapter Updated" : "Chapter Added",
        `${formattedChapterNumber} mapped to ${selectedParentUnit.chapterNumber}`
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Could not save chapter.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-xl rounded-3xl bg-surface border border-border p-6 shadow-2xl max-h-[90vh] overflow-y-auto thin-scrollbar"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border/80">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-light text-primary text-[10px] font-extrabold uppercase tracking-wider border border-primary/20">
                  {subjectCode} Distribution
                </span>
                <h2 className="text-lg font-extrabold text-foreground mt-1.5">
                  {editingChapter ? "Edit Custom Chapter" : "Add Custom Chapter"}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Divide official syllabus units to match your teaching notes, and map each chapter to its real parent unit.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer shrink-0"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 mt-5">
              {formError && (
                <div className="p-3 rounded-2xl bg-destructive/10 border border-destructive/20 text-xs font-semibold text-destructive">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Chapter # <span className="text-primary">*</span>
                  </label>
                  <div className="flex items-center rounded-2xl bg-background border border-border focus-within:border-secondary overflow-hidden">
                    <span className="pl-3.5 pr-1.5 text-xs font-bold text-muted select-none">
                      Ch.
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      placeholder="1"
                      value={chapterNum}
                      onChange={(e) => setChapterNum(e.target.value)}
                      className="w-full pr-3.5 py-2.5 bg-transparent text-xs font-bold text-foreground placeholder:text-muted/60 outline-hidden tabular-nums"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Chapter Title <span className="text-primary">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Measures of Location & Dispersion"
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden"
                  />
                </div>
              </div>

              {/* Required Official Parent Unit Mapping */}
              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Official Parent Unit (Required) <span className="text-primary">*</span>
                </label>
                <RoundedDropdown
                  value={parentUnitId}
                  onChange={handleParentChange}
                  options={parentOptions}
                  placeholder="Select real Edexcel parent unit..."
                />
                <p className="text-[10px] text-muted mt-1">
                  Links your custom chapter back to the official specification for grading &amp; mistake tracking.
                </p>
              </div>

              {/* Topic Tags from Selected Parent Unit */}
              {selectedParentUnit && selectedParentUnit.subtopics.length > 0 && (
                <div className="p-4 rounded-2xl bg-background border border-border/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-foreground">
                      Topics Covered from {selectedParentUnit.chapterNumber}
                    </span>
                    <span className="text-[10px] font-semibold text-muted">
                      {selectedTopics.length} selected (optional)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedParentUnit.subtopics.map((topic) => {
                      const active = selectedTopics.includes(topic);
                      return (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => toggleTopic(topic)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                            active
                              ? "bg-secondary text-white border-secondary shadow-2xs"
                              : "bg-surface text-muted border-border hover:text-foreground hover:border-secondary/40"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {topic}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Teacher Notes */}
              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Teaching Notes / Split Rationale (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Split Unit 1 into Ch 1 (calculations) and Ch 2 (graphs & skewness)..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden resize-none"
                />
              </div>

              {/* Optional PDFs & Links */}
              <ResourceAttachmentsEditor
                scope="syllabus"
                ownerId={subjectCode || "general"}
                resources={resources}
                onChange={setResources}
              />

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/70">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full bg-background border border-border text-xs font-bold text-muted hover:text-foreground cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSaving
                    ? "Saving..."
                    : editingChapter
                    ? "Save Changes"
                    : "Save Chapter"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
