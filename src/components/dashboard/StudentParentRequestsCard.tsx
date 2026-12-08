"use client";

import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/lib/context/NotificationContext";

interface ParentLinkItem {
  id: string;
  parent_id: string;
  relationship: string;
  status: string;
  linked_at: string;
  parent_name: string;
  parent_phone?: string | null;
}

export function StudentParentRequestsCard() {
  const { toast } = useToast();
  const [requests, setRequests] = useState<ParentLinkItem[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      if (!token) return;
      const res = await fetch("/api/parents/links", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const all: ParentLinkItem[] = Array.isArray(data.links) ? data.links : [];
        setRequests(all.filter((l) => l.status === "pending"));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleRespond = async (linkId: string, action: "accept" | "decline") => {
    setRespondingId(linkId);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/parents/links", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ link_id: linkId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to respond");

      toast.success(
        action === "accept" ? "Parent Linked" : "Request Declined",
        action === "accept"
          ? "Your parent can now view your progress and attendance."
          : "The parenting request has been declined."
      );
      setRequests((prev) => prev.filter((r) => r.id !== linkId));
    } catch (err: unknown) {
      toast.error("Action Failed", err instanceof Error ? err.message : "Could not update request.");
    } finally {
      setRespondingId(null);
    }
  };

  if (requests.length === 0) return null;

  return (
    <div className="space-y-3">
      {requests.map((req) => (
        <div
          key={req.id}
          className="p-4 sm:p-5 rounded-3xl bg-primary/10 border border-primary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary text-white flex items-center justify-center shrink-0 font-black text-sm">
              {req.parent_name.charAt(0).toUpperCase()}
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary block">
                Parenting Link Request ({req.relationship})
              </span>
              <p className="text-sm font-extrabold text-foreground">
                {req.parent_name}
                {req.parent_phone ? (
                  <span className="text-xs font-mono font-semibold text-muted ml-2">
                    ({req.parent_phone})
                  </span>
                ) : null}
              </p>
              <p className="text-xs text-muted mt-0.5">
                Accepting lets this parent view your grades, reports, and attendance.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={respondingId === req.id}
              onClick={() => handleRespond(req.id, "decline")}
              className="px-4 py-2 rounded-full bg-surface hover:bg-rose-500/10 border border-border text-xs font-bold text-rose-600 transition-all cursor-pointer disabled:opacity-50"
            >
              Decline
            </button>
            <button
              type="button"
              disabled={respondingId === req.id}
              onClick={() => handleRespond(req.id, "accept")}
              className="px-5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {respondingId === req.id ? "Saving..." : "Accept"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
