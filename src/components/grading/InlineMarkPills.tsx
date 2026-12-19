"use client";

export interface MarkPointItem {
  code?: string;
  awarded?: boolean;
  reason?: string;
}

interface InlineMarkPillsProps {
  markPoints?: MarkPointItem[];
  canEdit: boolean;
  onToggleMarkPoint?: (mpIndex: number) => void;
}

export function InlineMarkPills({
  markPoints,
  canEdit,
  onToggleMarkPoint,
}: InlineMarkPillsProps) {
  if (!Array.isArray(markPoints) || markPoints.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1 mt-1.5">
      {markPoints.map((mp, idx) => {
        const awarded = Boolean(mp?.awarded);
        const code = String(mp?.code || "M1");
        return (
          <button
            key={idx}
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onToggleMarkPoint?.(idx)}
            title={
              canEdit
                ? `${code} (${awarded ? "Awarded" : "Not awarded"}) — click to toggle\n${mp?.reason || ""}`
                : `${code}: ${mp?.reason || (awarded ? "Awarded" : "Not awarded")}`
            }
            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border transition-all ${
              awarded
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25"
            } ${canEdit ? "cursor-pointer hover:scale-105 active:scale-95" : "cursor-default"}`}
          >
            {code} {awarded ? "✓" : "✕"}
          </button>
        );
      })}
    </div>
  );
}
