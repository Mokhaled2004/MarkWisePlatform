import { computeGradeFromBoundaries, type GradeBoundaries } from "@/lib/grade-boundaries";

export type ErrorCategoryKey = "blank" | "proc" | "silly";

export interface CategorySummary {
  key: ErrorCategoryKey;
  title: string;
  color: string;
  tint: string;
  refs: string[];
  lostMarks: number;
  pctOfLost: number;
}

export interface RecoveryStep {
  label: string;
  score: number;
  total: number;
  pct: number;
  grade: string;
  color: string;
}

export interface BehaviourSignal {
  title: string;
  body: string;
}

export interface ActionPlanItem {
  priority: number;
  head: string;
  lostMarks: number;
  color: string;
  parts: string[];
  bullets: string[];
  doneWhen: string;
}

export interface RoutineDay {
  day: string;
  task: string;
}

export interface BehaviourDiagnosisResult {
  categories: Record<ErrorCategoryKey, CategorySummary>;
  totalLost: number;
  verdict: {
    hasErrors: boolean;
    profileBadge: string;
    title: string;
    description: string;
    accentColor: string;
  };
  recoverySteps: RecoveryStep[];
  signals: BehaviourSignal[];
  actionPlan: ActionPlanItem[];
  weeklyRoutine: RoutineDay[];
}

const META: Record<
  ErrorCategoryKey,
  { title: string; color: string; tint: string; head: string; why: string; doList: string[]; check: string }
> = {
  blank: {
    title: "Blank Questions",
    color: "#64748b",
    tint: "#f8fafc",
    head: "Knowledge or access gap",
    why: "Nothing was attempted. Possible reasons: topic not studied, time ran out, or low confidence to start.",
    doList: [
      "Re-study the exact topic, then redo the blank part without notes.",
      "Always write the formula or first line: method marks need something on the page.",
      "Practise 3 similar questions, from easy to exam level.",
    ],
    check: "Can start each question type unaided.",
  },
  proc: {
    title: "Wrong Procedure",
    color: "#dc2f3c",
    tint: "#fff5f5",
    head: "Method (know-how) gap",
    why: "The student tried but chose or ran the wrong method.",
    doList: [
      "Compare your working with the mark scheme and circle the first wrong line.",
      "Write a one-page method card: when to use it, steps, one worked example.",
      "Solve 5 mixed questions where you must first name the method.",
    ],
    check: "Can explain why this method applies.",
  },
  silly: {
    title: "Silly Mistakes",
    color: "#f08c00",
    tint: "#fffbeb",
    head: "Accuracy and checking habit",
    why: "The method looks known but execution slipped: copying, arithmetic, rounding or misreading.",
    doList: [
      "Underline what the question asks before solving.",
      "Keep the last 5 to 8 minutes for re-checking with a calculator.",
      "Keep a mistake log and read it before every mock.",
    ],
    check: "Two timed sets in a row with no slips.",
  },
};

export function analyzeBehaviourFromQuestions(
  rawQuestions: Array<Record<string, any>>,
  score: number,
  total: number,
  boundaries?: GradeBoundaries | null
): BehaviourDiagnosisResult {
  const buckets: Record<ErrorCategoryKey, { refs: string[]; lostMarks: number }> = {
    blank: { refs: [], lostMarks: 0 },
    proc: { refs: [], lostMarks: 0 },
    silly: { refs: [], lostMarks: 0 },
  };
  const errEvents: Array<{ qNum: number; partOrd: number; ref: string; cat: ErrorCategoryKey; lost: number }> = [];

  const partOrder = (label: string, fallbackIdx: number): number => {
    const ch = label.replace(/[^a-z]/gi, "").toLowerCase();
    return ch ? ch.charCodeAt(0) : 97 + fallbackIdx;
  };

  rawQuestions.forEach((rawQ, idx) => {
    const qNum = Number(rawQ?.question_number ?? rawQ?.paper_info?.question_number ?? idx + 1);
    const g = rawQ?.grading && typeof rawQ.grading === "object" ? rawQ.grading : rawQ;
    const rawParts: any[] = Array.isArray(g?.parts_grading)
      ? g.parts_grading
      : Array.isArray(rawQ?.parts)
      ? rawQ.parts
      : [];

    if (rawParts.length === 0) {
      const qAw = Number(g?.student_marks_awarded ?? g?.marks_awarded ?? rawQ?.marks_awarded ?? 0);
      const qTot = Number(g?.total_marks_available ?? rawQ?.paper_info?.total_marks ?? g?.total_marks ?? rawQ?.total_marks ?? 0);
      const lost = Math.max(0, qTot - qAw);
      if (lost > 0) {
        const fb = String(g?.question_feedback ?? rawQ?.examiner_feedback ?? "").toLowerCase();
        const cat: ErrorCategoryKey =
          qAw === 0 && /not attempted|omitted|blank|no relevant pages/i.test(fb) ? "blank" : "proc";
        buckets[cat].refs.push(`Q${qNum}`);
        buckets[cat].lostMarks += lost;
        errEvents.push({ qNum, partOrd: 97, ref: `Q${qNum}`, cat, lost });
      }
      return;
    }

    rawParts.forEach((pt, pIdx) => {
      const pAw = Number(pt?.marks_awarded ?? 0);
      const pTot = Number(pt?.marks_available ?? pt?.marks ?? 0);
      const lost = Math.max(0, pTot - pAw);
      if (lost <= 0) return;

      const label = String(pt?.part_label ?? String.fromCharCode(97 + pIdx));
      const cleanLabel = label.replace(/[()]/g, "");
      const ref = `Q${qNum}(${cleanLabel})`;
      const ansLow = String(pt?.student_answer_detected ?? "").trim().toLowerCase();
      const workLow = String(pt?.student_work ?? pt?.working_summary ?? "").trim().toLowerCase();
      const mps: Array<{ code?: string; awarded?: boolean; reason?: string }> = Array.isArray(
        pt?.mark_points_awarded
      )
        ? pt.mark_points_awarded
        : [];

      const allBlankReasons =
        mps.length > 0 &&
        mps.every((mp) => !mp.awarded && /no\s+handwritten\s+work|not\s+attempted/i.test(String(mp.reason || "")));
      const isBlank =
        pAw === 0 &&
        (allBlankReasons ||
          ((ansLow === "" || ansLow === "not attempted" || ansLow === "none" || ansLow === "blank") &&
            (workLow === "" || workLow.includes("no handwritten work") || workLow.includes("not attempted"))));

      if (isBlank) {
        buckets.blank.refs.push(ref);
        buckets.blank.lostMarks += lost;
        errEvents.push({ qNum, partOrd: partOrder(cleanLabel, pIdx), ref, cat: "blank", lost });
        return;
      }

      const lostMethod = mps.some((mp) => !mp.awarded && /^(d?m|ddm)/i.test(String(mp.code || "")));
      const fbLow = `${pt?.feedback || pt?.comment || ""} ${mps.map((m) => m.reason || "").join(" ")}`.toLowerCase();
      const looksWrongProc =
        lostMethod ||
        (pAw === 0 && /incorrect formula|wrong method|should be used|invalid method/i.test(fbLow));

      if (looksWrongProc) {
        buckets.proc.refs.push(ref);
        buckets.proc.lostMarks += lost;
        errEvents.push({ qNum, partOrd: partOrder(cleanLabel, pIdx), ref, cat: "proc", lost });
      } else {
        buckets.silly.refs.push(ref);
        buckets.silly.lostMarks += lost;
        errEvents.push({ qNum, partOrd: partOrder(cleanLabel, pIdx), ref, cat: "silly", lost });
      }
    });
  });

  const totalLost = buckets.blank.lostMarks + buckets.proc.lostMarks + buckets.silly.lostMarks;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

  const categories: Record<ErrorCategoryKey, CategorySummary> = {
    blank: {
      key: "blank",
      title: META.blank.title,
      color: META.blank.color,
      tint: META.blank.tint,
      refs: buckets.blank.refs,
      lostMarks: buckets.blank.lostMarks,
      pctOfLost: pct(buckets.blank.lostMarks, totalLost),
    },
    proc: {
      key: "proc",
      title: META.proc.title,
      color: META.proc.color,
      tint: META.proc.tint,
      refs: buckets.proc.refs,
      lostMarks: buckets.proc.lostMarks,
      pctOfLost: pct(buckets.proc.lostMarks, totalLost),
    },
    silly: {
      key: "silly",
      title: META.silly.title,
      color: META.silly.color,
      tint: META.silly.tint,
      refs: buckets.silly.refs,
      lostMarks: buckets.silly.lostMarks,
      pctOfLost: pct(buckets.silly.lostMarks, totalLost),
    },
  };

  const rank: ErrorCategoryKey[] = (["blank", "proc", "silly"] as ErrorCategoryKey[]).sort(
    (a, b) => categories[b].lostMarks - categories[a].lostMarks
  );
  const top = rank[0];
  const second = rank[1];
  const isClose =
    totalLost > 0 &&
    categories[top].lostMarks - categories[second].lostMarks <= Math.max(1, totalLost * 0.1);

  const verdict =
    totalLost === 0
      ? {
          hasErrors: false,
          profileBadge: "Full marks",
          title: "No lost marks recorded.",
          description: "Full credit achieved across all assessed questions.",
          accentColor: "#23964f",
        }
      : {
          hasErrors: true,
          profileBadge: isClose ? "Mixed profile: low separation" : "Clear leader",
          title: isClose
            ? `Mixed: ${META[top].head} + ${META[second].head.toLowerCase()}`
            : META[top].head,
          description: `${META[top].title} cost ${categories[top].lostMarks} of ${totalLost} lost marks (${categories[top].pctOfLost}%). ${META[top].why}`,
          accentColor: META[top].color,
        };

  const gradeFor = (s: number) => computeGradeFromBoundaries(s, total, boundaries).grade;
  const maxTotal = Math.max(1, total);
  let run = score;
  const recoverySteps: RecoveryStep[] = [
    {
      label: "Now",
      score: run,
      total: maxTotal,
      pct: pct(run, maxTotal),
      grade: gradeFor(run),
      color: "#12305e",
    },
    ...(
      [
        ["+ fix silly mistakes", categories.silly.lostMarks, META.silly.color],
        ["+ fix blank questions", categories.blank.lostMarks, META.blank.color],
        ["+ fix wrong procedures", categories.proc.lostMarks, META.proc.color],
      ] as Array<[string, number, string]>
    ).map(([label, add, color]) => {
      run = Math.min(maxTotal, run + add);
      return {
        label,
        score: run,
        total: maxTotal,
        pct: pct(run, maxTotal),
        grade: gradeFor(run),
        color,
      };
    }),
  ];

  // Behaviour signals (from student_behaviour_report logic)
  const signals: BehaviourSignal[] = [];
  const byQ = new Map<number, typeof errEvents>();
  errEvents
    .slice()
    .sort((a, b) => a.qNum - b.qNum || a.partOrd - b.partOrd)
    .forEach((ev) => {
      const list = byQ.get(ev.qNum) || [];
      list.push(ev);
      byQ.set(ev.qNum, list);
    });

  for (const [qNum, list] of byQ.entries()) {
    const qLost = list.reduce((s, e) => s + e.lost, 0);
    if (totalLost > 0 && qLost / totalLost >= 0.4) {
      signals.push({
        title: "Concentrated weakness.",
        body: `Question ${qNum} alone holds ${qLost} of ${totalLost} lost marks. Revise this topic first.`,
      });
    }
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur.cat === "blank" && prev.cat === "proc" && cur.partOrd === prev.partOrd + 1) {
        signals.push({
          title: "Possible chain effect.",
          body: `${cur.ref} was left blank right after a wrong method in ${prev.ref}. The student may have lost confidence or needed that answer. Practise continuing with an assumed value.`,
        });
      }
    }
    if (list.filter((e) => e.cat === "silly").length >= 2) {
      signals.push({
        title: "Slips cluster.",
        body: `Several slips inside Question ${qNum}: check for rushing, or one early value carried forward.`,
      });
    }
  }

  const lastQWithErr = errEvents.reduce((mx, e) => Math.max(mx, e.qNum), 0);
  const lateBlanks = errEvents.filter((e) => e.cat === "blank" && e.qNum === lastQWithErr);
  if (lateBlanks.length >= 2) {
    signals.push({
      title: "Possible time pressure.",
      body: `${lateBlanks.length} blanks sit in Question ${lastQWithErr}, the last question with errors. Confirm whether time ran out before calling it a study gap.`,
    });
  }

  // Action plan, highest priority first
  const activeRank = rank.filter((k) => categories[k].lostMarks > 0);
  const actionPlan: ActionPlanItem[] = activeRank.map((k, idx) => ({
    priority: idx + 1,
    head: META[k].head,
    lostMarks: categories[k].lostMarks,
    color: META[k].color,
    parts: categories[k].refs,
    bullets: META[k].doList,
    doneWhen: META[k].check,
  }));

  // 7-day routine
  const a = activeRank[0];
  const b = activeRank[1] || a;
  const c = activeRank[2] || b;
  const weeklyRoutine: RoutineDay[] = a
    ? [
        { day: "Day 1", task: "Review the paper and fill the mistake log" },
        { day: "Day 2", task: META[a].doList[0] },
        { day: "Day 3", task: META[a].doList[2] },
        { day: "Day 4", task: META[b].doList[0] },
        { day: "Day 5", task: META[c].doList[1] },
        { day: "Day 6", task: "Redo every lost part closed-book" },
        { day: "Day 7", task: "Timed mini-test, then compare the three categories" },
      ]
    : [];

  return { categories, totalLost, verdict, recoverySteps, signals, actionPlan, weeklyRoutine };
}
