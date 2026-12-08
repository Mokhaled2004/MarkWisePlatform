"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CustomDatePicker } from "@/components/ui/CustomDatePicker";
import { CustomTimePicker } from "@/components/ui/CustomTimePicker";
import { useToast } from "@/lib/context/NotificationContext";

export interface AnnouncementItem {
  id: string;
  teacher_id: string;
  cohort_id?: string | null;
  subject_code: string;
  title: string;
  message: string;
  priority: "NORMAL" | "IMPORTANT" | "URGENT" | string;
  event_date?: string | null;
  event_time?: string | null;
  is_pinned: boolean;
  created_at?: string;
}

interface AnnouncementModalProps {
  open: boolean;
  onClose: () => void;
  subjectCode: string;
  cohortId: string | null;
  editingItem?: AnnouncementItem | null;
  onSaved: () => void;
}

export function AnnouncementModal({
  open,
  onClose,
  subjectCode,
  cohortId,
  editingItem,
  onSaved,
}: AnnouncementModalProps) {
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "IMPORTANT" | "URGENT">("NORMAL");
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("16:00");
  const [isPinned, setIsPinned] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setMessage(editingItem.message);
      const p = (editingItem.priority || "NORMAL").toUpperCase();
      setPriority(p === "IMPORTANT" || p === "URGENT" ? p : "NORMAL");
      setEventDate(editingItem.event_date || "");
      setEventTime(editingItem.event_time || "16:00");
      setIsPinned(Boolean(editingItem.is_pinned));
    } else {
      setTitle("");
      setMessage("");
      setPriority("NORMAL");
      setEventDate("");
      setEventTime("16:00");
      setIsPinned(false);
    }
    setFormError(null);
  }, [open, editingItem]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim() || !message.trim()) {
      setFormError("Please enter both an announcement title and message.");
      return;
    }

    try {
      setIsSaving(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const payload = {
        ...(editingItem ? { id: editingItem.id } : {}),
        subject_code: subjectCode,
        cohort_id: cohortId,
        title: title.trim(),
        message: message.trim(),
        priority,
        event_date: eventDate.trim() || null,
        event_time: eventDate.trim() ? eventTime : null,
        is_pinned: isPinned,
      };

      const res = await fetch("/api/announcements", {
        method: editingItem ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save announcement.");

      toast.success(
        editingItem ? "Announcement Updated" : "Announcement Posted",
        eventDate.trim()
          ? `"${title.trim()}" added to Calendar for ${eventDate.trim()}.`
          : `"${title.trim()}" posted to cohort.`
      );
      onSaved();
      onClose();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Could not save announcement.");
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
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold uppercase tracking-wider">
                  {subjectCode} Broadcast
                </span>
                <h2 className="text-lg font-extrabold text-foreground mt-1.5">
                  {editingItem ? "Edit Announcement" : "New Cohort Announcement"}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Post a reminder or update. Add an optional date to display it on the Academic Calendar.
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

              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Title <span className="text-primary">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mock Exam 2 Revision Checklist"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-foreground block mb-1.5">
                  Message / Reminder <span className="text-primary">*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="Write details, instructions, or reminder notes for your students..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden resize-none"
                />
              </div>

              {/* Priority + Pin */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1.5">
                    Priority
                  </label>
                  <div className="inline-flex p-1 rounded-full bg-background border border-border">
                    {(
                      [
                        { id: "NORMAL", label: "Normal" },
                        { id: "IMPORTANT", label: "Important" },
                        { id: "URGENT", label: "Urgent" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPriority(p.id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                          priority === p.id
                            ? p.id === "URGENT"
                              ? "bg-destructive text-white"
                              : p.id === "IMPORTANT"
                              ? "bg-primary text-white"
                              : "bg-secondary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-background border border-border cursor-pointer self-start sm:self-end">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="accent-secondary w-3.5 h-3.5 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-foreground">Pin to top</span>
                </label>
              </div>

              {/* Optional Calendar Date & Time */}
              <div className="p-4 rounded-2xl bg-background/70 border border-border/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold text-foreground block">
                      Calendar Reminder Date (Optional)
                    </span>
                    <span className="text-[10px] text-muted">
                      If set, this announcement automatically appears on the Academic Calendar.
                    </span>
                  </div>
                  {eventDate && (
                    <button
                      type="button"
                      onClick={() => setEventDate("")}
                      className="text-[10px] font-bold text-destructive hover:underline cursor-pointer shrink-0"
                    >
                      Clear Date
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <CustomDatePicker
                    value={eventDate}
                    onChange={setEventDate}
                    placeholder="Optional date..."
                    openDirection="up"
                  />
                  {eventDate && (
                    <CustomTimePicker
                      value={eventTime}
                      onChange={setEventTime}
                      openDirection="up"
                    />
                  )}
                </div>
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
                    : editingItem
                    ? "Save Changes"
                    : "Post Announcement"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
