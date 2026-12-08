"use client";

import { useState, useRef } from "react";
import { useToast } from "@/lib/context/NotificationContext";

export interface ResourceItem {
  id: string;
  title: string;
  kind: "pdf" | "link";
  url: string;
  file_path?: string;
  file_name?: string;
  size_bytes?: number;
  created_at?: string;
}

interface ResourceAttachmentsEditorProps {
  scope: "assignments" | "syllabus";
  ownerId: string;
  resources: ResourceItem[];
  onChange: (next: ResourceItem[]) => void;
}

export function ResourceAttachmentsEditor({
  scope,
  ownerId,
  resources,
  onChange,
}: ResourceAttachmentsEditorProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("scope", scope);
      form.append("owner_id", ownerId || "general");
      form.append("title", file.name.replace(/\.[^.]+$/, ""));

      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/resources/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload PDF");
      onChange([...resources, data.resource]);
      toast.success("PDF Attached", `${file.name} uploaded.`);
    } catch (err: unknown) {
      toast.error("Upload Failed", err instanceof Error ? err.message : "Could not upload file.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAddLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
    const item: ResourceItem = {
      id: `lnk_${Date.now()}`,
      title: linkTitle.trim() || normalizedUrl,
      kind: "link",
      url: normalizedUrl,
      created_at: new Date().toISOString(),
    };
    onChange([...resources, item]);
    setLinkTitle("");
    setLinkUrl("");
    setShowLinkForm(false);
  };

  const handleRemove = (id: string) => {
    onChange(resources.filter((r) => r.id !== id));
  };

  return (
    <div className="rounded-2xl border border-border bg-surface-hover/50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Resources (PDFs &amp; Links) — Optional
          </p>
          <p className="text-[10px] text-muted">
            Students can view or download attached PDFs &amp; links. You can also attach later.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf,image/*"
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-full bg-white border border-border hover:bg-muted-light text-[11px] font-bold text-foreground transition-all cursor-pointer flex items-center gap-1"
          >
            <svg className="w-3.5 h-3.5 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            {uploading ? "Uploading..." : "Attach PDF"}
          </button>
          <button
            type="button"
            onClick={() => setShowLinkForm((v) => !v)}
            className="px-2.5 py-1.5 rounded-full bg-white border border-border hover:bg-muted-light text-[11px] font-bold text-foreground transition-all cursor-pointer flex items-center gap-1"
          >
            <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            Add Link
          </button>
        </div>
      </div>

      {showLinkForm && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 pt-1">
          <input
            type="text"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder="Label (e.g. Formula Sheet)"
            className="px-3 py-1.5 rounded-xl bg-white border border-border text-xs outline-none focus:border-primary"
          />
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://..."
            className="px-3 py-1.5 rounded-xl bg-white border border-border text-xs outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={handleAddLink}
            className="px-3 py-1.5 rounded-xl bg-secondary text-white text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            Add
          </button>
        </div>
      )}

      {resources.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {resources.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-border text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                    r.kind === "pdf"
                      ? "bg-rose-500/10 text-rose-700"
                      : "bg-blue-500/10 text-blue-700"
                  }`}
                >
                  {r.kind}
                </span>
                <span className="font-semibold text-foreground truncate">{r.title}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 rounded-lg bg-surface-hover hover:bg-muted-light text-[10px] font-bold text-foreground"
                >
                  View
                </a>
                {r.kind === "pdf" && (
                  <a
                    href={`${r.url}${r.url.includes("?") ? "&" : "?"}download=1`}
                    className="px-2 py-1 rounded-lg bg-surface-hover hover:bg-muted-light text-[10px] font-bold text-primary"
                  >
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleRemove(r.id)}
                  className="p-1 rounded-lg text-muted hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Remove resource"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
