export interface GradeBoundaries {
  max_mark?: number | null;
  "A*"?: number | null;
  A?: number | null;
  B?: number | null;
  C?: number | null;
  D?: number | null;
  E?: number | null;
}

const GRADE_ORDER: Array<keyof Omit<GradeBoundaries, "max_mark">> = [
  "A*",
  "A",
  "B",
  "C",
  "D",
  "E",
];

const GRADE_META: Record<string, { title: string; badge_color: string }> = {
  "A*": { title: "Outstanding", badge_color: "emerald" },
  A: { title: "Distinction", badge_color: "emerald" },
  B: { title: "Merit", badge_color: "blue" },
  C: { title: "Solid Pass", badge_color: "blue" },
  D: { title: "Developing", badge_color: "amber" },
  E: { title: "Threshold Pass", badge_color: "amber" },
  U: { title: "Needs Support", badge_color: "rose" },
};

export function hasUsableBoundaries(b: unknown): b is GradeBoundaries {
  if (!b || typeof b !== "object") return false;
  const rec = b as Record<string, unknown>;
  return GRADE_ORDER.some((g) => rec[g] !== null && rec[g] !== undefined && Number.isFinite(Number(rec[g])));
}

export function computeGradeFromBoundaries(
  awarded: number,
  totalAvailable: number,
  boundaries?: GradeBoundaries | null
): { grade: string; grade_title: string; badge_color: string; used_boundaries: boolean } {
  let grade: string;
  let usedBoundaries = false;

  if (hasUsableBoundaries(boundaries)) {
    usedBoundaries = true;
    grade = "U";
    for (const g of GRADE_ORDER) {
      const raw = boundaries[g];
      if (raw === null || raw === undefined) continue;
      const thresh = Number(raw);
      if (Number.isFinite(thresh) && awarded >= thresh) {
        grade = g;
        break;
      }
    }
  } else {
    const avail = Math.max(1, totalAvailable || 75);
    const pct = (awarded / avail) * 100;
    grade =
      pct >= 90
        ? "A*"
        : pct >= 80
          ? "A"
          : pct >= 70
            ? "B"
            : pct >= 60
              ? "C"
              : pct >= 50
                ? "D"
                : pct >= 40
                  ? "E"
                  : "U";
  }

  const meta = GRADE_META[grade] || GRADE_META.U;
  return {
    grade,
    grade_title: meta.title,
    badge_color: meta.badge_color,
    used_boundaries: usedBoundaries,
  };
}
