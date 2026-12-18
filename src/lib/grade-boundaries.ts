export interface GradeBoundaries {
  max_mark?: number | null;
  "A*"?: number | null;
  A?: number | null;
  B?: number | null;
  C?: number | null;
  D?: number | null;
  E?: number | null;
  "9"?: number | null;
  "8"?: number | null;
  "7"?: number | null;
  "6"?: number | null;
  "5"?: number | null;
  "4"?: number | null;
  "3"?: number | null;
  "2"?: number | null;
  "1"?: number | null;
  "9-1"?: Record<string, number | null> | null;
}

const GRADE_ORDER: Array<"A*" | "A" | "B" | "C" | "D" | "E"> = [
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

const NINE_ONE_ORDER = ["9", "8", "7", "6", "5", "4", "3", "2", "1"] as const;

const NINE_ONE_META: Record<string, { title: string; color: string }> = {
  "9": { title: "Distinction", color: "#059669" },
  "8": { title: "Distinction", color: "#059669" },
  "7": { title: "Merit", color: "#10B981" },
  "6": { title: "Strong Pass", color: "#3B82F6" },
  "5": { title: "Strong Pass", color: "#6366F1" },
  "4": { title: "Standard Pass", color: "#D97706" },
  "3": { title: "Pass", color: "#EA580C" },
  "2": { title: "Pass", color: "#DC2626" },
  "1": { title: "Pass", color: "#991B1B" },
  U: { title: "Unclassified", color: "#DC2626" },
};

export function computeGradeFromBoundaries(
  awarded: number,
  totalAvailable: number,
  boundaries?: GradeBoundaries | null,
  gradingScale?: string | null
): { grade: string; grade_title: string; badge_color: string; used_boundaries: boolean } {
  const isNineOne = gradingScale === "9-1";
  const pct = totalAvailable > 0 ? (awarded / totalAvailable) * 100 : 0;

  if (isNineOne) {
    const scaleBounds: Record<string, unknown> | null =
      boundaries && typeof boundaries["9-1"] === "object" && boundaries["9-1"] !== null
        ? (boundaries["9-1"] as Record<string, unknown>)
        : (boundaries as Record<string, unknown> | null | undefined) || null;
    if (scaleBounds && Object.keys(scaleBounds).length > 0) {
      const hasNumeric = NINE_ONE_ORDER.some(
        (g) => typeof scaleBounds[g] === "number" && (scaleBounds[g] as number) >= 0
      );
      if (hasNumeric) {
        for (const g of NINE_ONE_ORDER) {
          const threshold = scaleBounds[g];
          if (typeof threshold === "number" && awarded >= threshold) {
            return {
              grade: g,
              grade_title: NINE_ONE_META[g].title,
              badge_color: NINE_ONE_META[g].color,
              used_boundaries: true,
            };
          }
        }
        return {
          grade: "U",
          grade_title: NINE_ONE_META.U.title,
          badge_color: NINE_ONE_META.U.color,
          used_boundaries: true,
        };
      }
    }

    const fallbackGrade =
      pct >= 90
        ? "9"
        : pct >= 80
        ? "8"
        : pct >= 70
        ? "7"
        : pct >= 60
        ? "6"
        : pct >= 50
        ? "5"
        : pct >= 40
        ? "4"
        : pct >= 30
        ? "3"
        : pct >= 20
        ? "2"
        : pct >= 10
        ? "1"
        : "U";
    return {
      grade: fallbackGrade,
      grade_title: NINE_ONE_META[fallbackGrade].title,
      badge_color: NINE_ONE_META[fallbackGrade].color,
      used_boundaries: false,
    };
  }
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
