"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";
import { CustomDatePicker } from "@/components/ui/CustomDatePicker";
import { CustomTimePicker } from "@/components/ui/CustomTimePicker";
import { useToast } from "@/lib/context/NotificationContext";
import type { ClassSessionItem } from "@/components/recordings/SessionCalendar";

export interface ChapterOptionItem {
  id: string;
  label: string;
  source?: "custom" | "official";
}

interface SessionModalProps {
  open: boolean;
  onClose: () => void;
  subjectCode: string;
  cohortId: string | null;
  chapters: ChapterOptionItem[];
  editingSession?: ClassSessionItem | null;
  defaultDate?: string;
  focusRecording?: boolean;
  onSaved: () => void;
}

export function SessionModal({
  open,
  onClose,
  subjectCode,
  cohortId,
  chapters,
  editingSession,
  defaultDate,
  focusRecording = false,
  onSaved,
}: SessionModalProps) {
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [chapterSource, setChapterSource] = useState<"custom" | "official">("custom");
  const [chapterId, setChapterId] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [startTime, setStartTime] = useState("16:00");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [meetingUrl, setMeetingUrl] = useState("");
  const [recordingUrl, setRecordingUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingSession) {
      setTitle(editingSession.title);
      const matched = chapters.find((c) => c.id === editingSession.chapter_id);
      if (matched?.source) setChapterSource(matched.source);
      setChapterId(editingSession.chapter_id || chapters[0]?.id || "");
      setScheduledDate(editingSession.scheduled_date);
      setStartTime(editingSession.start_time || "16:00");
      setDurationMinutes(editingSession.duration_minutes || 60);
      setMeetingUrl(editingSession.meeting_url || "");
      setRecordingUrl(editingSession.recording_url || "");
      setNotes(editingSession.notes || "");
    } else {
      const today = new Date();
      const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(today.getDate()).padStart(2, "0")}`;

      setTitle("");
      setChapterId(chapters[0]?.id || "");
      setScheduledDate(defaultDate || todayStr);
      setStartTime("16:00");
      setDurationMinutes(60);
      setMeetingUrl("");
      setRecordingUrl("");
      setNotes("");
    }
    setFormError(null);
  }, [open, editingSession, defaultDate, chapters]);

  const chapterOptions: DropdownOption[] = useMemo(
    () => chapters.map((c) => ({ value: c.id, label: c.label })),
    [chapters]
  );

  const selectedChapter = useMemo(
    () => chapters.find((c) => c.id === chapterId) || null,
    [chapters, chapterId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError("Please enter a session title.");
      return;
    }
    if (!scheduledDate) {
      setFormError("Please pick a scheduled date.");
      return;
    }

    try {
      setIsSaving(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const cleanRecording = recordingUrl.trim();
      const payload = {
        ...(editingSession ? { id: editingSession.id } : {}),
        subject_code: subjectCode,
        cohort_id: cohortId,
        title: title.trim(),
        chapter_id: selectedChapter?.id || null,
        chapter_label: selectedChapter?.label || null,
        scheduled_date: scheduledDate,
        start_time: startTime || "16:00",
        duration_minutes: durationMinutes || 60,
        meeting_url: meetingUrl.trim() || null,
        recording_url: cleanRecording || null,
        status: cleanRecording ? "RECORDED" : "SCHEDULED",
        notes: notes.trim() || null,
      };

      const res = await fetch("/api/sessions", {
        method: editingSession ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save session.");

      toast.success(
        cleanRecording
          ? "Recording Saved"
          : editingSession
          ? "Meeting Updated"
          : "Meeting Scheduled",
        cleanRecording
          ? `"${title.trim()}" is now available in Recordings.`
          : `"${title.trim()}" scheduled for ${scheduledDate}.`
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Could not save session.");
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
                  {focusRecording
                    ? "Convert to Recording"
                    : editingSession
                    ? "Edit Session"
                    : "Schedule Live Meeting"}
                </span>
                <h2 className="text-lg font-extrabold text-foreground mt-1.5">
                  {focusRecording
                    ? "Add Recorded Session Link"
                    : editingSession
                    ? "Update Session & Links"
                    : "New Online Session"}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Schedule the live meeting first, then add the recording link after the session ends to publish it as a recorded class.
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

              {/* Title */}
              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Session / Recording Title <span className="text-primary">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Chapter 1 — Variance & Standard Deviation"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden"
                />
              </div>

              {/* Linked Chapter (My Chapters or Official Syllabus) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-bold text-foreground">
                    Related Chapter
                  </label>
                  <div className="flex items-center gap-1 bg-background p-0.5 rounded-full border border-border">
                    <button
                      type="button"
                      onClick={() => {
                        setChapterSource("custom");
                        const first = chapters.find((c) => c.source === "custom");
                        setChapterId(first?.id || "");
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                        chapterSource === "custom"
                          ? "bg-secondary text-white"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      My Chapters ({chapters.filter((c) => c.source === "custom").length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChapterSource("official");
                        const first = chapters.find((c) => c.source === "official");
                        setChapterId(first?.id || "");
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                        chapterSource === "official"
                          ? "bg-secondary text-white"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      Official Syllabus ({chapters.filter((c) => c.source === "official").length})
                    </button>
                  </div>
                </div>
                {(() => {
                  const filtered = chapters
                    .filter((c) => !c.source || c.source === chapterSource)
                    .map((c) => ({ value: c.id, label: c.label }));
                  return filtered.length > 0 ? (
                    <RoundedDropdown
                      value={chapterId}
                      onChange={setChapterId}
                      options={filtered}
                      placeholder="Select chapter..."
                    />
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-muted">
                      {chapterSource === "custom"
                        ? `No custom chapters for ${subjectCode} yet — switch to Official Syllabus above.`
                        : `No official syllabus chapters found for ${subjectCode}.`}
                    </div>
                  );
                })()}
              </div>

              {/* Date + Time + Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Date <span className="text-primary">*</span>
                  </label>
                  <CustomDatePicker
                    value={scheduledDate}
                    onChange={setScheduledDate}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Start Time
                  </label>
                  <CustomTimePicker
                    value={startTime}
                    onChange={setStartTime}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    min={10}
                    step={5}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground focus:border-secondary outline-hidden"
                  />
                </div>
              </div>

              {/* Meeting URL */}
              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Live Meeting Link (Zoom / Google Meet / Teams)
                </label>
                <input
                  type="url"
                  placeholder="https://meet.google.com/xxx-xxxx-xxx"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden font-mono"
                />
              </div>

              {/* Recording URL */}
              <div
                className={`p-3.5 rounded-2xl border ${
                  focusRecording
                    ? "bg-[#ecfdf5]/60 border-[#a7f3d0]"
                    : "bg-background/70 border-border/80"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-bold text-foreground">
                    Recorded Session Link (After Meeting Ends)
                  </label>
                  <span className="text-[10px] font-bold text-success">
                    Auto-marks as Recorded
                  </span>
                </div>
                <input
                  type="url"
                  autoFocus={focusRecording}
                  placeholder="https://drive.google.com/... or https://youtu.be/..."
                  value={recordingUrl}
                  onChange={(e) => setRecordingUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-success outline-hidden font-mono"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Session Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Topics covered, homework reminders, or timestamps..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden resize-none"
                />
              </div>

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
                    : recordingUrl.trim()
                    ? "Save as Recorded"
                    : editingSession
                    ? "Update Meeting"
                    : "Schedule Meeting"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
