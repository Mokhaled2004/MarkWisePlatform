"use client";

import type { CopyPatternHit, NearMissInfo } from "@/lib/grading-insights";

interface SubmissionBadgesProps {
  nearMiss?: NearMissInfo | null;
  copyHits?: CopyPatternHit[] | null;
}

export function SubmissionBadges({ nearMiss, copyHits }: SubmissionBadgesProps) {
  if (!nearMiss && (!copyHits || copyHits.length === 0)) return null;

  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {nearMiss && (
        <span
          className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[9px] font-extrabold"
          title={`Scored ${nearMiss.marksNeeded} mark(s) below Grade ${nearMiss.nextGrade} (${nearMiss.threshold} marks)`}
        >
          {nearMiss.marksNeeded}m to {nearMiss.nextGrade}
        </span>
      )}
      {copyHits && copyHits.length > 0 && (
        <span
          className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[9px] font-extrabold"
          title={copyHits
            .map((h) => `Q${h.questionNumber}: similar wrong working with ${h.peerNames.join(", ")}`)
            .join("\n")}
        >
          Similar Q{copyHits.map((h) => h.questionNumber).join(",")}
        </span>
      )}
    </div>
  );
}
