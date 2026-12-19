import { computeGradeFromBoundaries, type GradeBoundaries } from "@/lib/grade-boundaries";

export interface InsightsSubmissionLike {
  id: string;
  student_name: string;
  candidate_number?: string | null;
  total_marks_awarded: number;
  total_marks_available: number;
  teacher_score_override?: number | null;
  submission_status: string;
  report_data?: Record<string, any> | null;
}

export interface NearMissInfo {
  currentGrade: string;
  nextGrade: string;
  marksNeeded: number;
  threshold: number;
}

export interface QuestionHeatmapCell {
  questionNumber: number;
  avgPct: number;
  avgAwarded: number;
  avgAvailable: number;
  attemptCount: number;
}

export interface CopyPatternHit {
  questionNumber: number;
  peerNames: string[];
  snippet: string;
}

const LETTER_LADDER = ["A*", "A", "B", "C", "D", "E"] as const;
const NINE_ONE_LADDER = ["9", "8", "7", "6", "5", "4", "3", "2", "1"] as const;

export function getEffectiveScore(item: InsightsSubmissionLike): number {
  return item.teacher_score_override !== null && item.teacher_score_override !== undefined
    ? item.teacher_score_override
    : item.total_marks_awarded;
}

/**
 * Normalizes a question object from either past-paper or classified report_data.
 */
export function normalizeReportQuestion(q: any): {
  questionNumber: number;
  marksAwarded: number;
  marksAvailable: number;
  parts: any[];
  workingSummary: string;
  studentAnswer: string;
  reviewNotes: string[];
} {
  const isClassified = q?.paper_info !== undefined || q?.matched !== undefined;
  const g = isClassified ? q?.grading || {} : q || {};
  const questionNumber = Number(
    isClassified ? q?.paper_info?.question_number || q?.page_index || 0 : q?.question_number || 0
  );
  const marksAwarded = Number(
    isClassified ? g?.student_marks_awarded ?? 0 : q?.marks_awarded ?? 0
  );
  const marksAvailable = Number(
    isClassified
      ? g?.total_marks_available ?? q?.paper_info?.total_marks ?? 0
      : q?.total_marks_available ?? 0
  );
  const parts = Array.isArray(isClassified ? g?.parts_grading : q?.parts)
    ? (isClassified ? g.parts_grading : q.parts)
    : [];
  const workingSummary = parts
    .map((p: any) => String(p?.working_summary || "").trim())
    .filter(Boolean)
    .join(" | ");
  const studentAnswer = parts
    .map((p: any) => String(p?.student_answer_detected || "").trim())
    .filter(Boolean)
    .join(" | ");
  const reviewNotes = Array.isArray(q?.review_notes) ? q.review_notes.map(String) : [];
  return {
    questionNumber,
    marksAwarded,
    marksAvailable,
    parts,
    workingSummary,
    studentAnswer,
    reviewNotes,
  };
}

/**
 * Detects if a graded student is within 1..2 marks below the next grade boundary.
 */
export function computeNearMissInfo(
  awarded: number,
  totalAvailable: number,
  boundaries?: GradeBoundaries | null,
  gradingScale?: string | null
): NearMissInfo | null {
  if (!totalAvailable || totalAvailable <= 0) return null;
  const isNineOne = gradingScale === "9-1";
  const ladder = isNineOne ? NINE_ONE_LADDER : LETTER_LADDER;

  const scaleBounds: Record<string, unknown> | null =
    isNineOne && boundaries && typeof boundaries["9-1"] === "object" && boundaries["9-1"] !== null
      ? (boundaries["9-1"] as Record<string, unknown>)
      : ((boundaries as Record<string, unknown> | null | undefined) ?? null);

  const thresholds: Array<{ grade: string; threshold: number }> = [];
  for (const grade of ladder) {
    const explicit = scaleBounds?.[grade];
    if (typeof explicit === "number" && explicit >= 0) {
      thresholds.push({ grade: String(grade), threshold: explicit });
    }
  }

  // Fallback to percentage thresholds if paper boundaries are not configured
  const effectiveThresholds =
    thresholds.length > 0
      ? thresholds
      : isNineOne
      ? [90, 80, 70, 60, 50, 40, 30, 20, 10].map((pct, i) => ({
          grade: NINE_ONE_LADDER[i],
          threshold: Math.ceil((pct / 100) * totalAvailable),
        }))
      : [90, 80, 70, 60, 50, 40].map((pct, i) => ({
          grade: LETTER_LADDER[i],
          threshold: Math.ceil((pct / 100) * totalAvailable),
        }));

  const current = computeGradeFromBoundaries(awarded, totalAvailable, boundaries, gradingScale).grade;
  let bestNext: NearMissInfo | null = null;

  for (const t of effectiveThresholds) {
    const diff = t.threshold - awarded;
    if (diff >= 1 && diff <= 2 && t.grade !== current) {
      if (!bestNext || diff < bestNext.marksNeeded) {
        bestNext = {
          currentGrade: current,
          nextGrade: t.grade,
          marksNeeded: diff,
          threshold: t.threshold,
        };
      }
    }
  }
  return bestNext;
}

export function hasLampFlags(item: InsightsSubmissionLike): boolean {
  const rd = item.report_data || {};
  if (rd.needs_manual_review) return true;
  if (Array.isArray(rd.manual_review_items) && rd.manual_review_items.length > 0) return true;
  const qs = Array.isArray(rd.questions) ? rd.questions : [];
  return qs.some((q: any) => Array.isArray(q?.review_notes) && q.review_notes.length > 0);
}

export function needsAttentionReview(
  item: InsightsSubmissionLike,
  boundaries?: GradeBoundaries | null,
  gradingScale?: string | null
): boolean {
  if (item.submission_status === "PENDING_GRADING") return false;
  if (hasLampFlags(item)) return true;
  return (
    computeNearMissInfo(
      getEffectiveScore(item),
      item.total_marks_available,
      boundaries,
      gradingScale
    ) !== null
  );
}

export function computeQuestionHeatmap(items: InsightsSubmissionLike[]): QuestionHeatmapCell[] {
  const map = new Map<number, { awardedSum: number; availSum: number; count: number }>();

  for (const item of items) {
    if (item.submission_status === "PENDING_GRADING") continue;
    const qs = Array.isArray(item.report_data?.questions) ? item.report_data!.questions : [];
    for (const rawQ of qs) {
      const n = normalizeReportQuestion(rawQ);
      if (!n.questionNumber || n.marksAvailable <= 0) continue;
      const cur = map.get(n.questionNumber) || { awardedSum: 0, availSum: 0, count: 0 };
      cur.awardedSum += n.marksAwarded;
      cur.availSum += n.marksAvailable;
      cur.count += 1;
      map.set(n.questionNumber, cur);
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([questionNumber, agg]) => ({
      questionNumber,
      avgPct: agg.availSum > 0 ? Math.round((agg.awardedSum / agg.availSum) * 100) : 0,
      avgAwarded: Number((agg.awardedSum / agg.count).toFixed(1)),
      avgAvailable: Number((agg.availSum / agg.count).toFixed(1)),
      attemptCount: agg.count,
    }));
}

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/line\s*\d+\s*:/g, "")
    .replace(/[^a-z0-9.=+-/]+/g, " ")
    .trim();
}

/**
 * Finds pairs of submissions in the same task with near-identical wrong working/answers on a question.
 */
export function detectCopyPatterns(
  items: InsightsSubmissionLike[]
): Map<string, CopyPatternHit[]> {
  const result = new Map<string, CopyPatternHit[]>();
  const graded = items.filter((it) => it.submission_status !== "PENDING_GRADING");
  if (graded.length < 2) return result;

  // Map: `${qNum}::${normalizedSignature}` -> list of { id, studentName, snippet }
  const buckets = new Map<
    string,
    Array<{ id: string; studentName: string; qNum: number; snippet: string }>
  >();

  for (const item of graded) {
    const qs = Array.isArray(item.report_data?.questions) ? item.report_data!.questions : [];
    for (const rawQ of qs) {
      const n = normalizeReportQuestion(rawQ);
      if (!n.questionNumber || n.marksAvailable <= 0) continue;
      // Only flag unusual similarity when marks were lost (wrong working/answer)
      if (n.marksAwarded >= n.marksAvailable) continue;
      const rawSig = n.workingSummary || n.studentAnswer;
      const norm = normalizeForComparison(rawSig);
      if (norm.length < 18 || norm.includes("not attempted") || norm.includes("no handwritten")) {
        continue;
      }
      const key = `${n.questionNumber}::${norm}`;
      const list = buckets.get(key) || [];
      list.push({
        id: item.id,
        studentName: item.student_name,
        qNum: n.questionNumber,
        snippet: rawSig.slice(0, 90),
      });
      buckets.set(key, list);
    }
  }

  for (const entries of buckets.values()) {
    const uniqueStudents = new Set(entries.map((e) => e.id));
    if (uniqueStudents.size < 2) continue;
    for (const e of entries) {
      const peers = entries
        .filter((other) => other.id !== e.id)
        .map((other) => other.studentName);
      const existing = result.get(e.id) || [];
      existing.push({
        questionNumber: e.qNum,
        peerNames: Array.from(new Set(peers)),
        snippet: e.snippet,
      });
      result.set(e.id, existing);
    }
  }

  return result;
}
