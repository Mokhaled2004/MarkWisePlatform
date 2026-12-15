import { NextResponse } from "next/server";
import { eq, asc, and, ne, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, mistakeResolutions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentActiveStudentIds } from "@/lib/server/parent-scope";
import {
  categorizeMistakeText,
  MistakeTimelinePoint,
  TrackedMistake,
} from "@/lib/mistakeCategorizer";
import { resolveSyllabusTopicName } from "@/lib/syllabus-lookup";
import { loadSyllabusTopicMapFromDb } from "@/lib/server/syllabus-db";

function formatMarkBadge(rawCode: string, awarded: boolean): string {
  const cleaned = String(rawCode || "M1").trim().replace(/^[+xX✓✗]\s*/, "");
  const m = cleaned.match(/^([a-zA-Z]+)\s*(\d*)\s*(.*)$/);
  if (!m) return awarded ? cleaned || "M1" : "M0";
  const letters = m[1];
  const digits = m[2] || "1";
  const qualifier = (m[3] || "").replace(/\s+/g, "");
  return awarded ? `${letters}${digits}${qualifier}` : `${letters}0`;
}

function stripLatexForNote(text: string): string {
  return String(text || "")
    .replace(/\$/g, "")
    .replace(/\\frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "($1/$2)")
    .replace(/\\(?:text|mathrm|mathbf|mathit)\s*\{([^}]*)\}/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\cap/g, "∩")
    .replace(/\\cup/g, "∪")
    .replace(/\\le(?:q)?/g, "≤")
    .replace(/\\ge(?:q)?/g, "≥")
    .replace(/\\approx/g, "≈")
    .replace(/\\sum/g, "Σ")
    .replace(/\\[,;!]/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildAnnotationReason(
  mps: ReturnType<typeof normalizeMarkPoints>,
  fallbackFeedback: string
): string {
  if (mps && mps.length > 0) {
    const allBlank = mps.every(
      (mp) =>
        !mp.awarded &&
        /no\s+handwritten\s+work|not\s+attempted/i.test(mp.reason)
    );
    if (allBlank) {
      const codes = mps.map((mp) => mp.badge).join(" ");
      return `No relevant working was shown, so ${codes}.`;
    }
    const items = mps
      .map((mp) => {
        const cleanReason = stripLatexForNote(mp.reason).replace(/\.$/, "");
        return cleanReason ? `${mp.badge} – ${cleanReason}.` : `${mp.badge}.`;
      })
      .filter(Boolean);
    if (items.length > 0) return items.join(" ");
  }
  return stripLatexForNote(fallbackFeedback);
}

function normalizeMarkPoints(raw: unknown) {
  if (!Array.isArray(raw)) return undefined;
  const pts = raw
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
    .map((m) => {
      const code = String(m.code || "M1").trim();
      const awarded = Boolean(m.awarded);
      return {
        code,
        badge: formatMarkBadge(code, awarded),
        awarded,
        reason: String(m.reason || "").trim(),
      };
    });
  return pts.length > 0 ? pts : undefined;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");

    const authHeader = request.headers.get("authorization");
    let userId: string | null = null;
    let userRole = "teacher";
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        userId = payload.sub;
        userRole = payload.role || "teacher";
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "Authentication required.", mistakes: [], timeline: [], total: 0 }, { status: 401 });
    }

    let parentStudentIds: string[] | null = null;
    if (userId && userRole === "parent") {
      parentStudentIds = await getParentActiveStudentIds(userId);
      if (parentStudentIds.length === 0) {
        return NextResponse.json({ mistakes: [], timeline: [], total: 0 });
      }
    }

    // Order chronologically ASC to track improvement across subsequent tasks
    const rows = await withDbRetry(async () => {
      const conditions = [ne(studentSubmissions.submission_status, "PENDING_GRADING")];

      if (userId) {
        if (userRole === "student") {
          conditions.push(eq(studentSubmissions.user_id, userId));
        } else if (userRole === "parent" && parentStudentIds) {
          conditions.push(inArray(studentSubmissions.user_id, parentStudentIds));
        } else {
          conditions.push(eq(assignments.teacher_id, userId));
        }
      }
      if (cohortId) {
        conditions.push(eq(assignments.cohort_id, cohortId));
      }

      return await db
        .select({
          id: studentSubmissions.id,
          student_name: studentSubmissions.student_name,
          candidate_number: studentSubmissions.candidate_number,
          report_data: studentSubmissions.report_data,
          created_at: studentSubmissions.created_at,
          assignment_id: assignments.id,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          subject_code: assignments.subject_code,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(and(...conditions))
        .orderBy(asc(studentSubmissions.created_at));
    });

    const syllabusMaps = await loadSyllabusTopicMapFromDb(userId);
    const rawMistakes: TrackedMistake[] = [];
    const timeline: MistakeTimelinePoint[] = [];

    // Track which categories each student had in each submission
    const studentSubsMap = new Map<
      string,
      Array<{ submissionId: string; categories: Set<string>; paperTitle: string }>
    >();

    for (const row of rows) {
      const rep = (row.report_data || {}) as Record<string, any>;
      const questions: any[] = Array.isArray(rep.questions) ? rep.questions : [];
      const paperTitle = rep.paper_title || row.assignment_title || "Assessment";
      const assignmentType = (row.assignment_type || "classified").toLowerCase();
      const subjectCode = rep.paper_code || rep.subject_code || row.subject_code || "WST01";
      const ts = row.created_at ? new Date(row.created_at).getTime() : Date.now();
      const detectedAt = row.created_at
        ? new Date(row.created_at).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "";

      let subMarksLost = 0;
      let subMistakeCount = 0;
      const subCats = new Set<string>();

      questions.forEach((q, qIdx) => {
        const isAuto = q.grading !== undefined || q.paper_info !== undefined;
        if (isAuto && !q.matched) return;
        const qFeedbackStr = String(
          (isAuto ? q.grading?.question_feedback : q.examiner_feedback) || ""
        );
        if (
          q.is_failed === true ||
          /evaluation\s+failed|all\s+vision\s+models\s+failed|please\s+re-run\s+grading/i.test(
            qFeedbackStr
          )
        ) {
          return;
        }

        const qNum = isAuto
          ? Number(q.paper_info?.question_number ?? qIdx + 1)
          : Number(q.question_number ?? qIdx + 1);
        const rawUnitTitle = isAuto
          ? String(q.paper_info?.chapter_title || "General Topic")
          : String(q.chapter_title || "General Topic");
        const unitTitle = resolveSyllabusTopicName(rawUnitTitle, subjectCode, syllabusMaps) || "General Topic";
        const parts: any[] = isAuto
          ? Array.isArray(q.grading?.parts_grading)
            ? q.grading.parts_grading
            : []
          : Array.isArray(q.parts)
          ? q.parts
          : [];

        if (parts.length > 0) {
          parts.forEach((pt, pIdx) => {
            const avail = Number(pt.marks_available ?? pt.marks ?? 0);
            const awarded = Number(pt.marks_awarded ?? 0);
            const lost = Math.max(0, avail - awarded);
            if (lost <= 0) return;

            const reason =
              pt.feedback ||
              pt.comment ||
              (isAuto ? q.grading?.question_feedback : q.examiner_feedback) ||
              "Marks deducted against official mark scheme.";
            const mps = normalizeMarkPoints(pt.mark_points_awarded);
            const annotationReason = buildAnnotationReason(mps, String(reason));
            const cat = categorizeMistakeText(`${annotationReason} ${pt.student_answer || ""}`);

            subMarksLost += lost;
            subMistakeCount += 1;
            subCats.add(cat.category);

            rawMistakes.push({
              id: `${row.id}_q${qNum}_${pIdx}`,
              status: "MONITORED",
              category: cat.category,
              categoryLabel: cat.label,
              subjectCode,
              studentName: row.student_name,
              candidateNumber: row.candidate_number,
              paperTitle,
              assignmentType,
              questionNumber: qNum,
              partLabel: String(pt.part_label || pt.label || `(${pIdx + 1})`),
              unitTitle,
              marksLost: lost,
              marksAvailable: avail,
              marksAwarded: awarded,
              studentAnswer: String(pt.student_answer || "See handwritten script"),
              workingSummary: String(pt.working_summary || ""),
              examinerReason: annotationReason,
              goldenRule: String(pt.golden_rule || pt.goldenRule || "").trim(),
              markPoints: mps,
              detectedAt,
              timestamp: ts,
              submissionId: row.id,
              occurrenceCount: 1,
              actionRequired: cat.actionRequired,
              actionPlan: cat.actionPlan,
            });
          });
        } else {
          const avail = Number(isAuto ? q.grading?.total_marks_available : q.total_marks) || 0;
          const awarded = Number(isAuto ? q.grading?.student_marks_awarded : q.marks_awarded) || 0;
          const lost = Math.max(0, avail - awarded);
          if (lost <= 0) return;

          const reason =
            (isAuto ? q.grading?.question_feedback : q.examiner_feedback) ||
            "Marks deducted against official mark scheme.";
          const cat = categorizeMistakeText(reason);

          subMarksLost += lost;
          subMistakeCount += 1;
          subCats.add(cat.category);

          rawMistakes.push({
            id: `${row.id}_q${qNum}`,
            status: "MONITORED",
            category: cat.category,
            categoryLabel: cat.label,
            subjectCode,
            studentName: row.student_name,
            candidateNumber: row.candidate_number,
            paperTitle,
            assignmentType,
            questionNumber: qNum,
            partLabel: "Full Q",
            unitTitle,
            marksLost: lost,
            marksAvailable: avail,
            marksAwarded: awarded,
            studentAnswer: "See handwritten script",
            workingSummary: "",
            examinerReason: String(reason),
            goldenRule: String(q.golden_rule || q.grading?.golden_rule || "").trim(),
            detectedAt,
            timestamp: ts,
            submissionId: row.id,
            occurrenceCount: 1,
            actionRequired: cat.actionRequired,
            actionPlan: cat.actionPlan,
          });
        }
      });

      timeline.push({
        submissionId: row.id,
        studentName: row.student_name,
        paperTitle,
        assignmentType,
        date: detectedAt,
        timestamp: ts,
        marksLost: subMarksLost,
        mistakeCount: subMistakeCount,
      });

      if (!studentSubsMap.has(row.student_name)) {
        studentSubsMap.set(row.student_name, []);
      }
      studentSubsMap.get(row.student_name)!.push({
        submissionId: row.id,
        categories: subCats,
        paperTitle,
      });
    }

    const metaBySub = new Map(
      rows.map((r) => [r.id, { assignmentId: r.assignment_id, assignmentTitle: r.assignment_title }])
    );

    // Load manually conquered mistakes from Neon DB
    let conqueredSet = new Set<string>();
    try {
      const resRows = await withDbRetry(async () => {
        return await db.select({ id: mistakeResolutions.mistake_id }).from(mistakeResolutions);
      });
      conqueredSet = new Set(resRows.map((r) => r.id));
    } catch {
      // ignore if table not yet migrated
    }

    // Evaluate per-student progression across tasks
    const mistakes = rawMistakes
      .map((m) => {
        const stuSubs = studentSubsMap.get(m.studentName) || [];
        const currentIdx = stuSubs.findIndex((s) => s.submissionId === m.submissionId);
        const laterSubs = currentIdx >= 0 ? stuSubs.slice(currentIdx + 1) : [];
        const totalOccurrences = stuSubs.filter((s) => s.categories.has(m.category)).length;

        let status = m.status;
        let progressNote: string | undefined;

        if (conqueredSet.has(m.id)) {
          status = "CONQUERED";
          progressNote = "Marked as conquered";
        } else if (laterSubs.length > 0) {
          const repeatedLater = laterSubs.some((s) => s.categories.has(m.category));
          if (repeatedLater) {
            status = "REPEATED";
            progressNote = `Repeated in later task (${totalOccurrences} tasks total)`;
          } else {
            status = "CONQUERED";
            progressNote = `Avoided in ${laterSubs.length} subsequent task${laterSubs.length > 1 ? "s" : ""}`;
          }
        } else if (totalOccurrences >= 2) {
          status = "REPEATED";
          progressNote = `Occurred across ${totalOccurrences} tasks`;
        }

        const meta = metaBySub.get(m.submissionId);
        return {
          ...m,
          assignmentId: meta?.assignmentId,
          assignmentTitle: meta?.assignmentTitle,
          occurrenceCount: totalOccurrences,
          status,
          progressNote,
        };
      })
      .reverse(); // Most recent first for the list

    const timelineWithIds = timeline.map((t) => ({
      ...t,
      assignmentId: metaBySub.get(t.submissionId)?.assignmentId,
    }));

    return NextResponse.json({ mistakes, timeline: timelineWithIds });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load mistake bank.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
