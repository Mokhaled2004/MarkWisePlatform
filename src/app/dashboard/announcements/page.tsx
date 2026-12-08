"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  AnnouncementModal,
  AnnouncementItem,
} from "@/components/announcements/AnnouncementModal";

type FilterTab = "ALL" | "PINNED" | "SCHEDULED";

function formatCreated(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function AnnouncementsPage() {
  const { isTeacher, role } = useAuth();
  const { activeCohort, activeCohortId } = useCohort();
  const { toast } = useToast();
  const isStudent = !isTeacher && (role === "student" || role === "parent");
  const subjectCode = activeCohort?.subject_code || "WST01";

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnnouncementItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchAnnouncements = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/announcements?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const handleTogglePin = async (item: AnnouncementItem) => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/announcements", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id: item.id, toggle_pin: !item.is_pinned }),
      });
      if (!res.ok) throw new Error("Failed to update pin");
      fetchAnnouncements();
    } catch {
      toast.error("Error", "Could not update pin state.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/announcements?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE", headers }
      );
      if (!res.ok) throw new Error("Failed to delete");

      toast.info("Announcement Deleted", deleteTarget.title);
      setDeleteTarget(null);
      fetchAnnouncements();
    } catch {
      toast.error("Delete Failed", "Could not delete announcement.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return announcements.filter((a) => {
      if (filter === "PINNED" && !a.is_pinned) return false;
      if (filter === "SCHEDULED" && !a.event_date) return false;
      if (q) {
        return (
          a.title.toLowerCase().includes(q) ||
          a.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [announcements, filter, searchQuery]);

  const priorityBadge = (p: string) => {
    const up = (p || "NORMAL").toUpperCase();
    if (up === "URGENT") {
      return {
        label: "Urgent",
        cls: "bg-destructive/10 text-destructive border-destructive/20",
      };
    }
    if (up === "IMPORTANT") {
      return {
        label: "Important",
        cls: "bg-primary-light text-primary-hover border-primary/25",
      };
    }
    return {
      label: "Update",
      cls: "bg-secondary-light text-secondary border-secondary/15",
    };
  };

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-secondary">
              Cohort Broadcasts
            </span>
            {activeCohort && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {activeCohort.name}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Announcements &amp; Reminders
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Post class updates, exam reminders, and schedule notices. Dated reminders automatically appear on the Academic Calendar.
          </p>
        </div>

        {!isStudent && (
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setModalOpen(true);
            }}
            className="h-10 px-5 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer self-start lg:self-auto"
          >
            + New Announcement
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex h-10 items-center p-1 rounded-full bg-surface border border-border shadow-2xs self-start">
          {(
            [
              { id: "ALL", label: `All (${announcements.length})` },
              { id: "PINNED", label: "Pinned" },
              { id: "SCHEDULED", label: "On Calendar" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-8 px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center ${
                  active
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            placeholder="Search announcements..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden shadow-2xs"
          />
        </div>
      </div>

      {/* Announcements List */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading announcements..." />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-surface rounded-3xl border border-dashed border-border/80">
          <h3 className="text-base font-extrabold text-foreground">No Announcements Yet</h3>
          <p className="text-xs text-muted max-w-md mt-1">
            {isStudent
              ? "Your teacher hasn't posted any announcements for this cohort yet."
              : "Post an announcement or dated reminder to keep your cohort informed."}
          </p>
          {!isStudent && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              className="mt-4 px-5 py-2 rounded-full bg-secondary text-white text-xs font-bold cursor-pointer"
            >
              + Post First Announcement
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const badge = priorityBadge(item.priority);
            return (
              <div
                key={item.id}
                className={`bg-surface rounded-3xl border p-5 sm:p-6 shadow-2xs transition-all space-y-3 ${
                  item.is_pinned ? "border-secondary/40" : "border-border/80"
                }`}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    {item.is_pinned && (
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary text-white text-[10px] font-extrabold">
                        Pinned
                      </span>
                    )}
                    {item.event_date && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#f5f3ff] text-[#6d28d9] border border-[#ddd6fe] text-[10px] font-bold">
                        Calendar: {item.event_date}
                        {item.event_time ? ` · ${item.event_time}` : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {item.created_at && (
                      <span className="text-[11px] text-muted">
                        {formatCreated(item.created_at)}
                      </span>
                    )}
                    {!isStudent && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(item)}
                          className="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-bold text-foreground hover:border-secondary cursor-pointer"
                        >
                          {item.is_pinned ? "Unpin" : "Pin"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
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
                </div>

                <div>
                  <h2 className="text-base font-extrabold text-foreground">{item.title}</h2>
                  <p className="text-xs text-foreground/85 mt-1.5 leading-relaxed whitespace-pre-line">
                    {item.message}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <AnnouncementModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        subjectCode={subjectCode}
        cohortId={activeCohortId}
        editingItem={editingItem}
        onSaved={fetchAnnouncements}
      />

      {/* Reusable Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Announcement?"
        description="This removes the announcement from your cohort feed and calendar."
        itemLabel={deleteTarget?.title}
        confirmLabel="Delete"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
