"use client";

import { useState, useRef, useEffect } from "react";
import { exportMarkbookCsv, exportMarkbookXlsx, type ExportableSubmission } from "@/lib/markbook-export";

interface MarkbookExportMenuProps {
  title: string;
  items: ExportableSubmission[];
}

export function MarkbookExportMenu({ title, items }: MarkbookExportMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="h-10 px-3.5 rounded-full bg-surface hover:bg-surface-hover border border-border text-xs font-bold text-foreground transition-all cursor-pointer inline-flex items-center gap-1.5 shrink-0"
        title="Export class markbook as CSV or Excel (.xlsx)"
      >
        <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        <span>Export</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-44 rounded-2xl bg-surface border border-border shadow-xl p-1.5 z-40 space-y-0.5">
          <button
            type="button"
            onClick={() => {
              exportMarkbookCsv(title, items);
              setOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-foreground hover:bg-surface-hover transition-colors cursor-pointer flex items-center justify-between"
          >
            <span>Export CSV</span>
            <span className="text-[10px] font-mono text-muted">.csv</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportMarkbookXlsx(title, items);
              setOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-foreground hover:bg-surface-hover transition-colors cursor-pointer flex items-center justify-between"
          >
            <span>Export Excel</span>
            <span className="text-[10px] font-mono text-muted">.xlsx</span>
          </button>
        </div>
      )}
    </div>
  );
}
