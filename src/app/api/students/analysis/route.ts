import { NextResponse } from "next/server";
import { eq, asc, and, ne, or, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, teacherCohorts } from "@/lib/db/schema";
import { categorizeMistakeText, TrackedMistake } from "@/lib/mistakeCategorizer";
import { verifyToken } from "@/lib/server/auth-db";
import { resolveSyllabusTopicName } from "@/lib/syllabus-lookup";
import { loadSyllabusTopicMapFromDb } from "@/lib/server/syllabus-db";

export async function GET(request: Request) {
  try {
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
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("student_id")?.trim() || "";
    const studentName = searchParams.get("student_name")?.trim() || "";
    const cohortId = searchParams.get("cohort_id")?.trim() || "";

    if (!studentId && !studentName) {
      return NextResponse.json({ error: "student_id or student_name is required." }, { status: 400 });
    }

    const rows = await withDbRetry(async () => {
      const matchConds = [];
      if (studentId) matchConds.push(eq(studentSubmissions.user_id, studentId));
      if (studentName) {
        matchConds.push(sql`LOWER(TRIM(${studentSubmissions.student_name})) = ${studentName.toLowerCase()}`);
      }

      const conditions = [
        ne(studentSubmissions.submission_status, "PENDING_GRADING"),
        matchConds.length === 2 ? or(matchConds[0], matchConds[1])! : matchConds[0],
        userRole === "student"
          ? eq(studentSubmissions.user_id, userId!)
          : eq(assignments.teacher_id, userId!),
      ];
      if (cohortId) conditions.push(eq(assignments.cohort_id, cohortId));

      return await db
        .select({
          id: studentSubmissions.id,
          paper_id: studentSubmissions.paper_id,
          student_name: studentSubmissions.student_name,
          candidate_number: studentSubmissions.candidate_number,
          total_marks_awarded: studentSubmissions.total_marks_awarded,
          total_marks_available: studentSubmissions.total_marks_available,
          percentage: studentSubmissions.percentage,
          grade: studentSubmissions.grade,
          teacher_score_override: studentSubmissions.teacher_score_override,
          teacher_feedback: studentSubmissions.teacher_feedback,
          submission_status: studentSubmissions.submission_status,
          report_data: studentSubmissions.report_data,
          created_at: studentSubmissions.created_at,
          assignment_id: assignments.id,
          assignment_paper_id: assignments.paper_id,
          assignment_title: assignments.title,
          assignment_type: assignments.type,
          subject_code: assignments.subject_code,
          cohort_name: teacherCohorts.name,
        })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .leftJoin(teacherCohorts, eq(assignments.cohort_id, teacherCohorts.id))
        .where(and(...conditions))
        .orderBy(asc(studentSubmissions.created_at));
    });

    const syllabusMaps = await loadSyllabusTopicMapFromDb(userId);
    const rawMistakes: TrackedMistake[] = [];
    const subCategories: Array<{ submissionId: string; cats: Set<string> }> = [];

    const timeline = rows.map((row) => {
      const rep = (row.report_data || {}) as Record<string, any>;
      const questions: any[] = Array.isArray(rep.questions) ? rep.questions : [];
      const effectiveAwarded =
        row.teacher_score_override !== null && row.teacher_score_override !== undefined
          ? row.teacher_score_override
          : row.total_marks_awarded;
      const avail = Math.max(1, row.total_marks_available || 75);
      const pctNum = Math.round((effectiveAwarded / avail) * 100);
      const dateStr = row.created_at
        ? new Date(row.created_at).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "";
      const ts = row.created_at ? new Date(row.created_at).getTime() : Date.now();
      const catsInSub = new Set<string>();
      let subLost = 0;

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
        const qNum = Number(isAuto ? q.paper_info?.question_number ?? qIdx + 1 : q.question_number ?? qIdx + 1);
        const rawUnitTitle = String(
          (isAuto ? q.paper_info?.chapter_title : q.chapter_title) || "General Topic"
        );
        const unitTitle =
          resolveSyllabusTopicName(
            rawUnitTitle,
            rep.paper_code || rep.subject_code || row.subject_code,
            syllabusMaps
          ) || "General Topic";
        const parts: any[] = isAuto
          ? Array.isArray(q.grading?.parts_grading)
            ? q.grading.parts_grading
            : []
          : Array.isArray(q.parts)
          ? q.parts
          : [];

        if (parts.length > 0) {
          parts.forEach((pt, pIdx) => {
            const pAvail = Number(pt.marks_available ?? pt.marks ?? 0);
            const pAw = Number(pt.marks_awarded ?? 0);
            const lost = Math.max(0, pAvail - pAw);
            if (lost <= 0) return;
            const reason =
              pt.feedback ||
              pt.comment ||
              (isAuto ? q.grading?.question_feedback : q.examiner_feedback) ||
              "Marks deducted.";
            const cat = categorizeMistakeText(`${reason} ${pt.student_answer || ""}`);
            catsInSub.add(cat.category);
            subLost += lost;
            rawMistakes.push({
              id: `${row.id}_q${qNum}_${pIdx}`,
              status: "MONITORED",
              category: cat.category,
              categoryLabel: cat.label,
              subjectCode: row.subject_code || "WST01",
              studentName: row.student_name,
              candidateNumber: row.candidate_number,
              paperTitle: rep.paper_title || row.assignment_title,
              assignmentType: (row.assignment_type || "classified").toLowerCase(),
              assignmentId: row.assignment_id,
              assignmentTitle: row.assignment_title,
              questionNumber: qNum,
              partLabel: String(pt.part_label || pt.label || `(${pIdx + 1})`),
              unitTitle,
              marksLost: lost,
              marksAvailable: pAvail,
              marksAwarded: pAw,
              studentAnswer: String(pt.student_answer || ""),
              workingSummary: String(pt.working_summary || ""),
              examinerReason: String(reason),
              goldenRule: cat.goldenRule,
              detectedAt: dateStr,
              timestamp: ts,
              submissionId: row.id,
              occurrenceCount: 1,
              actionRequired: cat.actionRequired,
              actionPlan: cat.actionPlan,
            });
          });
        } else {
          const qAvail = Number(isAuto ? q.grading?.total_marks_available : q.total_marks) || 0;
          const qAw = Number(isAuto ? q.grading?.student_marks_awarded : q.marks_awarded) || 0;
          const lost = Math.max(0, qAvail - qAw);
          if (lost <= 0) return;
          const reason =
            (isAuto ? q.grading?.question_feedback : q.examiner_feedback) || "Marks deducted.";
          const cat = categorizeMistakeText(reason);
          catsInSub.add(cat.category);
          subLost += lost;
          rawMistakes.push({
            id: `${row.id}_q${qNum}`,
            status: "MONITORED",
            category: cat.category,
            categoryLabel: cat.label,
            subjectCode: row.subject_code || "WST01",
            studentName: row.student_name,
            candidateNumber: row.candidate_number,
            paperTitle: rep.paper_title || row.assignment_title,
            assignmentType: (row.assignment_type || "classified").toLowerCase(),
            assignmentId: row.assignment_id,
            assignmentTitle: row.assignment_title,
            questionNumber: qNum,
            partLabel: "Full Q",
            unitTitle,
            marksLost: lost,
            marksAvailable: qAvail,
            marksAwarded: qAw,
            studentAnswer: "",
            workingSummary: "",
            examinerReason: String(reason),
            goldenRule: cat.goldenRule,
            detectedAt: dateStr,
            timestamp: ts,
            submissionId: row.id,
            occurrenceCount: 1,
            actionRequired: cat.actionRequired,
            actionPlan: cat.actionPlan,
          });
        }
      });

      subCategories.push({ submissionId: row.id, cats: catsInSub });

      return {
        id: row.id,
        paperId: row.paper_id,
        assignmentPaperId: row.assignment_paper_id,
        subjectCode: row.subject_code,
        title: row.assignment_title,
        paperTitle: rep.paper_title || row.assignment_title,
        type: (row.assignment_type || "classified").toLowerCase(),
        awarded: effectiveAwarded,
        available: avail,
        pctNum,
        percentage: `${pctNum}%`,
        grade: row.grade,
        marksLost: subLost,
        status: row.submission_status,
        date: dateStr,
        teacherFeedback: row.teacher_feedback,
        teacherScoreOverride: row.teacher_score_override,
        reportData: row.report_data,
        cohortName: row.cohort_name,
      };
    });

    const mistakes = rawMistakes
      .map((m) => {
        const idx = subCategories.findIndex((s) => s.submissionId === m.submissionId);
        const later = idx >= 0 ? subCategories.slice(idx + 1) : [];
        const occ = subCategories.filter((s) => s.cats.has(m.category)).length;
        let status = m.status;
        if (later.length > 0) {
          status = later.some((s) => s.cats.has(m.category)) ? "REPEATED" : "CONQUERED";
        } else if (occ >= 2) {
          status = "REPEATED";
        }
        return { ...m, occurrenceCount: occ, status };
      })
      .reverse();

    const avgPct =
      timeline.length > 0
        ? Math.round(timeline.reduce((s, r) => s + r.pctNum, 0) / timeline.length)
        : 0;
    const trendLabel =
      timeline.length >= 2
        ? timeline[timeline.length - 1].pctNum >= timeline[0].pctNum
          ? `Improving (+${timeline[timeline.length - 1].pctNum - timeline[0].pctNum}%)`
          : `Needs Support (${timeline[timeline.length - 1].pctNum - timeline[0].pctNum}%)`
        : "Baseline Established";

    return NextResponse.json({
      student_name: rows[0]?.student_name || studentName,
      candidate_number: rows[0]?.candidate_number || null,
      cohort_name: rows[0]?.cohort_name || null,
      average_pct: avgPct,
      trend_label: trendLabel,
      reports: [...timeline].reverse(),
      timeline,
      mistakes,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to analyze student.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
