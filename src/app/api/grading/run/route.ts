import { NextResponse } from "next/server";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import { eq, and, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions, assignments, users, subscriptions } from "@/lib/db/schema";
import { sendUserNotification } from "@/lib/server/push";
import { verifyToken } from "@/lib/server/auth-db";
import { readSubmissionFile, getMimeType, saveCohortReportJson } from "@/lib/server/storage";
import { resolveCohortSlugById } from "@/lib/server/cohort-paths";
import { computeGradeFromBoundaries } from "@/lib/grade-boundaries";
import { fetchPaperGradeBoundaries, fetchCohortGradingScale } from "@/lib/server/grade-boundaries";

export const maxDuration = 900;

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || "http://127.0.0.1:8000";
const PYTHON_REQUEST_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes

async function postFormLongTimeout(
  targetUrl: string,
  formData: FormData,
  signal?: AbortSignal
): Promise<{ ok: boolean; status: number; text: () => Promise<string>; json: () => Promise<any> }> {
  const reqRes = new Response(formData);
  const contentType = reqRes.headers.get("content-type") || "multipart/form-data";
  const bodyBuf = Buffer.from(await reqRes.arrayBuffer());
  const parsed = new URL(targetUrl);
  const transport = parsed.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      reject(abortErr);
      return;
    }

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: parsed.pathname + parsed.search,
        method: "POST",
        timeout: PYTHON_REQUEST_TIMEOUT_MS,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(bodyBuf.length),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on("error", (err) => {
          if (signal) signal.removeEventListener("abort", onAbort);
          reject(err);
        });
        res.on("aborted", () => {
          if (signal) signal.removeEventListener("abort", onAbort);
          reject(new Error("Python grading connection aborted."));
        });
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          const status = res.statusCode || 500;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: async () => raw,
            json: async () => JSON.parse(raw),
          });
        });
      }
    );

    const onAbort = () => {
      req.destroy();
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      reject(abortErr);
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    req.on("timeout", () => {
      req.destroy(new Error(`Python grading engine timed out after ${PYTHON_REQUEST_TIMEOUT_MS / 60000} minutes.`));
    });

    req.on("error", (err) => {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(err);
    });

    req.on("close", () => {
      if (signal) signal.removeEventListener("abort", onAbort);
    });

    req.write(bodyBuf);
    req.end();
  });
}

class DeferredHandoffError extends Error {
  jobId: string;
  completedQuestions: number;
  constructor(jobId: string, completedQuestions: number) {
    super("Grading deferred in background while waiting for AI models.");
    this.name = "DeferredHandoffError";
    this.jobId = jobId;
    this.completedQuestions = completedQuestions;
  }
}

interface CachedQuestionEntry {
  subject_code: string;
  paper_title: string;
  session: string;
  session_name?: string;
  year?: number | string;
  question_number: number;
  chapter_title?: string;
  total_marks?: number;
  cached_at?: number;
}

async function gradeSingleSubmission(params: {
  sub: typeof studentSubmissions.$inferSelect;
  asg: typeof assignments.$inferSelect;
  cachedMap: CachedQuestionEntry[] | null;
  paperTitleHint?: string | null;
  signal?: AbortSignal;
  onStep?: (stepIndex: number) => void;
}): Promise<{
  report: Record<string, unknown>;
  newCache: CachedQuestionEntry[] | null;
}> {
  const { sub, asg, cachedMap, paperTitleHint, signal, onStep } = params;

  onStep?.(0);
  if (!sub.file_path) {
    throw new Error(`No uploaded file attached for ${sub.student_name}.`);
  }

  const fileBuf = await readSubmissionFile(sub.file_path);
  const fname = path.basename(sub.file_path);
  const mime = getMimeType(fname);
  const isPastPaper = asg.type === "pastpaper";
  const gradingScale = await fetchCohortGradingScale(asg.cohort_id);

  if (isPastPaper) {
    if (!asg.paper_id) {
      throw new Error("Please map a saved past paper to this assignment first.");
    }

    onStep?.(1);
    const pyForm = new FormData();
    const blob = new Blob([new Uint8Array(fileBuf)], { type: mime });
    pyForm.append("file", blob, fname);
    pyForm.append("student_name", sub.student_name);
    pyForm.append("candidate_number", sub.candidate_number || "0000");
    pyForm.append("paper_code", asg.subject_code || "WST01");
    pyForm.append("paper_id", asg.paper_id);
    pyForm.append("paper_title", paperTitleHint || asg.title);
    pyForm.append("persist", "false");

    const paperBoundaries = await fetchPaperGradeBoundaries(asg.paper_id);
    if (paperBoundaries) {
      pyForm.append("grade_boundaries", JSON.stringify(paperBoundaries));
    }

    onStep?.(2);
    let reportPayload: Record<string, unknown>;
    const enqueueRes = await fetch(
      `${PYTHON_BACKEND_URL}/api/corrections/grade-submission/enqueue`,
      { method: "POST", body: pyForm, signal }
    ).catch(() => null);

    if (enqueueRes && enqueueRes.status === 202) {
      const enq = (await enqueueRes.json()) as { job_id?: string };
      if (!enq?.job_id) {
        throw new Error("Grading could not be queued right now. Please try again in a moment.");
      }
      const deadline = Date.now() + 12 * 60 * 1000;
      let completedReport: Record<string, unknown> | null = null;
      let lastJobStatus = "queued";
      let lastCompletedQ = 0;
      while (Date.now() < deadline) {
        if (signal?.aborted) throw new Error("Grading cancelled.");
        await new Promise((r) => setTimeout(r, 2500));
        const pollRes = await fetch(
          `${PYTHON_BACKEND_URL}/api/corrections/jobs/${encodeURIComponent(enq.job_id)}`,
          { signal }
        );
        if (!pollRes.ok) continue;
        const job = (await pollRes.json()) as {
          status?: string;
          report?: Record<string, unknown>;
          error?: string;
          completed_questions?: number;
        };
        if (job.status) lastJobStatus = job.status;
        if (typeof job.completed_questions === "number") lastCompletedQ = job.completed_questions;
        if (job.status === "completed" && job.report) {
          completedReport = job.report;
          break;
        }
        if (job.status === "failed") {
          console.error(`Python grading job ${enq.job_id} failed:`, job.error);
          throw new Error(
            "Grading could not be completed right now. Please try again in a moment."
          );
        }
        if (job.status === "cancelled") {
          throw new Error("Grading cancelled.");
        }
      }
      if (!completedReport) {
        if (lastJobStatus === "deferred" || lastJobStatus === "queued" || lastJobStatus === "processing") {
          throw new DeferredHandoffError(enq.job_id, lastCompletedQ);
        }
        throw new Error("Grading is taking longer than expected. Please try again in a moment.");
      }
      onStep?.(3);
      reportPayload = completedReport;
    } else {
      // Fallback to synchronous endpoint if older engine without /enqueue is running
      const pyRes = await postFormLongTimeout(
        `${PYTHON_BACKEND_URL}/api/corrections/grade-submission`,
        pyForm,
        signal
      );

      if (!pyRes.ok) {
        const errText = await pyRes.text();
        console.error(`Python grading engine error (${pyRes.status}): ${errText}`);
        throw new Error("Grading could not be completed right now. Please try again in a moment.");
      }

      onStep?.(3);
      reportPayload = (await pyRes.json()) as Record<string, unknown>;
    }
    reportPayload.grading_mode = "pastpaper";
    if ((paperBoundaries || gradingScale === "9-1") && !reportPayload.is_incomplete) {
      const gInfo = computeGradeFromBoundaries(
        Number(reportPayload.total_marks_awarded || 0),
        Number(reportPayload.total_marks_available || 75),
        paperBoundaries,
        gradingScale
      );
      reportPayload.grade = gInfo.grade;
      reportPayload.grade_title = gInfo.grade_title;
      reportPayload.badge_color = gInfo.badge_color;
      reportPayload.grade_boundaries_used = gInfo.used_boundaries;
    }
    return { report: reportPayload, newCache: null };
  }

  // Classified / Quiz / Mock Exam -> use cached question_map if available, otherwise detect on 1st submission & cache
  onStep?.(1);
  const pyForm = new FormData();
  const blob = new Blob([new Uint8Array(fileBuf)], { type: mime });
  pyForm.append("files", blob, fname);
  pyForm.append("subject_code", asg.subject_code || "WST01");

  if (cachedMap && cachedMap.length > 0) {
    pyForm.append("cached_questions", JSON.stringify(cachedMap));
  }

  onStep?.(2);
  let classifiedReport: Record<string, any>;
  const clsEnqueueRes = await fetch(
    `${PYTHON_BACKEND_URL}/api/classified/match-and-grade/enqueue`,
    { method: "POST", body: pyForm, signal }
  ).catch(() => null);

  if (clsEnqueueRes && clsEnqueueRes.status === 202) {
    const enq = (await clsEnqueueRes.json()) as { job_id?: string };
    if (!enq?.job_id) {
      throw new Error("Grading could not be queued right now. Please try again in a moment.");
    }
    const deadline = Date.now() + 12 * 60 * 1000;
    let completedReport: Record<string, any> | null = null;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new Error("Grading cancelled.");
      await new Promise((r) => setTimeout(r, 2500));
      const pollRes = await fetch(
        `${PYTHON_BACKEND_URL}/api/corrections/jobs/${encodeURIComponent(enq.job_id)}`,
        { signal }
      );
      if (!pollRes.ok) continue;
      const job = (await pollRes.json()) as {
        status?: string;
        report?: Record<string, any>;
        error?: string;
      };
      if (job.status === "completed" && job.report) {
        completedReport = job.report;
        break;
      }
      if (job.status === "failed") {
        throw new Error(
          job.error || "Grading could not be completed right now. Please try again in a moment."
        );
      }
    }
    if (!completedReport) {
      throw new Error("Grading is taking longer than expected. Please try again in a moment.");
    }
    onStep?.(3);
    classifiedReport = completedReport;
  } else {
    const pyRes = await postFormLongTimeout(
      `${PYTHON_BACKEND_URL}/api/classified/match-and-grade`,
      pyForm,
      signal
    );

    if (!pyRes.ok) {
      const errText = await pyRes.text();
      console.error(`Python classified engine error (${pyRes.status}): ${errText}`);
      throw new Error("Grading could not be completed right now. Please try again in a moment.");
    }

    onStep?.(3);
    classifiedReport = (await pyRes.json()) as Record<string, any>;
  }

  if (
    classifiedReport.status === "not_found" ||
    (Number(classifiedReport.matched_count || 0) === 0 &&
      Number(classifiedReport.total_marks_available || 0) === 0)
  ) {
    const firstMsg =
      Array.isArray(classifiedReport.questions) && classifiedReport.questions[0]?.message
        ? String(classifiedReport.questions[0].message)
        : String(
            classifiedReport.message ||
              "No matching question was found in the ingested past paper bank."
          );
    throw new Error(firstMsg);
  }

  const awarded = Number(classifiedReport.total_marks_awarded || 0);
  const available = Number(classifiedReport.total_marks_available || 0);
  const pctNum = available > 0 ? Math.round((awarded / available) * 100) : 0;
  const computedGrade =
    gradingScale === "9-1"
      ? computeGradeFromBoundaries(awarded, available, null, gradingScale).grade
      : pctNum >= 90
      ? "A*"
      : pctNum >= 80
      ? "A"
      : pctNum >= 70
      ? "B"
      : pctNum >= 60
      ? "C"
      : pctNum >= 50
      ? "D"
      : "U";

  // Extract matched questions to cache on the assignment if not yet cached
  let newCache: CachedQuestionEntry[] | null = null;
  if ((!cachedMap || cachedMap.length === 0) && Array.isArray(classifiedReport.questions)) {
    const nowTs = Date.now();
    const extracted = classifiedReport.questions
      .filter((q: any) => q.matched && q.paper_info)
      .map((q: any) => ({
        subject_code: q.paper_info.subject_code,
        paper_title: q.paper_info.paper_title,
        session: q.paper_info.session,
        session_name: q.paper_info.session_name,
        year: q.paper_info.year,
        question_number: q.paper_info.question_number,
        chapter_title: q.paper_info.chapter_title,
        total_marks: q.paper_info.total_marks,
        cached_at: nowTs,
      }));
    if (extracted.length > 0) {
      newCache = extracted;
    }
  }

  return {
    report: {
      ...classifiedReport,
      grading_mode: "auto",
      used_cache: Boolean(cachedMap && cachedMap.length > 0),
      student_name: sub.student_name,
      candidate_number: sub.candidate_number || "0000",
      grade: computedGrade,
    },
    newCache,
  };
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        teacherId = payload.sub;
      }
    }

    const body = await request.json();
    const submissionId: string | undefined = body.submission_id;
    const submissionIds: string[] | undefined = Array.isArray(body.submission_ids)
      ? body.submission_ids
      : undefined;
    const assignmentId: string | undefined = body.assignment_id;
    const paperTitleHint: string | undefined = body.paper_title;
    const wantsStream = Boolean(body.stream);
    const isBatch = Boolean(body.is_batch);

    if (!submissionId && !assignmentId && (!submissionIds || submissionIds.length === 0)) {
      return NextResponse.json(
        { error: "Provide submission_id, submission_ids, or assignment_id." },
        { status: 400 }
      );
    }

    // Load target submissions + their assignment
    const targets = await withDbRetry(async () => {
      if (submissionId) {
        return await db
          .select({ sub: studentSubmissions, asg: assignments })
          .from(studentSubmissions)
          .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
          .where(eq(studentSubmissions.id, submissionId))
          .limit(1);
      }
      if (submissionIds && submissionIds.length > 0) {
        const rows = await db
          .select({ sub: studentSubmissions, asg: assignments })
          .from(studentSubmissions)
          .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
          .where(
            assignmentId
              ? eq(studentSubmissions.assignment_id, assignmentId)
              : sql`${studentSubmissions.id} = ANY(${submissionIds})`
          );
        const wanted = new Set(submissionIds);
        return rows.filter((r) => wanted.has(r.sub.id));
      }
      return await db
        .select({ sub: studentSubmissions, asg: assignments })
        .from(studentSubmissions)
        .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(
          and(
            eq(studentSubmissions.assignment_id, assignmentId!),
            eq(studentSubmissions.submission_status, "PENDING_GRADING")
          )
        );
    });

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "No pending submissions found to grade." },
        { status: 404 }
      );
    }

    const asg = targets[0].asg;
    const CACHE_TTL_MS = 4 * 60 * 60 * 1000; // Auto-expire classified question cache after 4 hours
    const rawCache = Array.isArray(asg.question_map)
      ? (asg.question_map as CachedQuestionEntry[])
      : null;
    const isCacheFresh = Boolean(
      rawCache &&
        rawCache.length > 0 &&
        typeof rawCache[0]?.cached_at === "number" &&
        Date.now() - rawCache[0].cached_at < CACHE_TTL_MS
    );
    let activeCache = isCacheFresh ? rawCache : null;

    const finalizeCreditsAndNotification = async (succeeded: number) => {
      if (succeeded <= 0) return;
      const notifyUserId = teacherId || asg.teacher_id;
      if (!notifyUserId) return;

      await withDbRetry(async () => {
        await db
          .update(users)
          .set({
            credits: sql`GREATEST(0, ${users.credits} - ${succeeded})`,
          })
          .where(eq(users.id, notifyUserId));

        await db
          .insert(subscriptions)
          .values({
            id: `sub_plan_${crypto.randomUUID()}`,
            user_id: notifyUserId,
            plan_id: "starter",
            status: "active",
            papers_limit: 3,
            papers_used: succeeded,
          })
          .onConflictDoUpdate({
            target: subscriptions.user_id,
            set: {
              papers_used: sql`${subscriptions.papers_used} + ${succeeded}`,
              updated_at: new Date(),
            },
          });
      });

      await sendUserNotification({
        userId: notifyUserId,
        title: "AI Grading Complete",
        message:
          targets.length === 1
            ? `Graded ${targets[0].sub.student_name} for "${asg.title}"`
            : `Graded ${succeeded}/${targets.length} submissions for "${asg.title}"`,
        type: "success",
        link: "/dashboard/grading",
      });
    };

    const processOne = async (
      row: (typeof targets)[number],
      onStep?: (stepIndex: number) => void
    ) => {
      const { report, newCache } = await gradeSingleSubmission({
        sub: row.sub,
        asg,
        cachedMap: activeCache,
        paperTitleHint,
        signal: request.signal,
        onStep,
      });

      if (newCache && newCache.length > 0) {
        activeCache = newCache;
        await withDbRetry(async () => {
          await db
            .update(assignments)
            .set({ question_map: newCache })
            .where(eq(assignments.id, asg.id));
        });
      }

      onStep?.(4);
      const totalAwarded = Math.round(Number(report.total_marks_awarded || 0));
      const totalAvailable = Math.max(
        1,
        Math.round(Number(report.total_marks_available || row.sub.total_marks_available || 75))
      );
      const percentage = String(
        report.percentage || `${Math.round((totalAwarded / totalAvailable) * 100)}%`
      );
      const rawGrade = String(report.grade || "").trim();
      const pctVal = parseFloat(String(percentage).replace("%", "")) || 0;
      const fallbackGrade =
        pctVal >= 90 ? "A*" : pctVal >= 80 ? "A" : pctVal >= 70 ? "B" : pctVal >= 60 ? "C" : pctVal >= 50 ? "D" : pctVal >= 40 ? "E" : "U";
      const grade = !rawGrade || rawGrade === "—" || rawGrade === "-" ? fallbackGrade : rawGrade;

      await withDbRetry(async () => {
        await db
          .update(studentSubmissions)
          .set({
            paper_id: asg.paper_id || row.sub.paper_id,
            total_marks_awarded: totalAwarded,
            total_marks_available: totalAvailable,
            percentage,
            grade,
            report_data: report,
            submission_status: "AI_GRADED",
          })
          .where(eq(studentSubmissions.id, row.sub.id));
      });

      try {
        const cohortSlug = await resolveCohortSlugById(asg.cohort_id);
        await saveCohortReportJson({
          cohortSlug,
          type: asg.type,
          assignmentId: asg.id,
          assignmentTitle: asg.title,
          submissionId: row.sub.id,
          report,
        });
      } catch (fsErr) {
        console.warn("Could not write cohort report JSON:", fsErr);
      }
    };

    if (!wantsStream && isBatch) {
      const queued: Array<{ submission_id: string; job_id: string }> = [];
      for (const row of targets) {
        if (row.asg.type !== "pastpaper") {
          return NextResponse.json(
            {
              error:
                "Overnight batch grading is currently only supported for Past Paper assignments. Use Grade Now instead.",
            },
            { status: 400 }
          );
        }
        if (!row.asg.paper_id) {
          return NextResponse.json(
            { error: "Please map a saved past paper to this assignment first." },
            { status: 400 }
          );
        }
        if (!row.sub.file_path) {
          return NextResponse.json(
            { error: `No uploaded file attached for ${row.sub.student_name}.` },
            { status: 400 }
          );
        }
        const fileBuf = await readSubmissionFile(row.sub.file_path);
        const fname = path.basename(row.sub.file_path) || "submission.pdf";
        const mime = getMimeType(fname);
        const pyForm = new FormData();
        pyForm.append("file", new Blob([new Uint8Array(fileBuf)], { type: mime }), fname);
        pyForm.append("student_name", row.sub.student_name);
        pyForm.append("candidate_number", row.sub.candidate_number || "0000");
        pyForm.append("paper_code", row.asg.subject_code || "WST01");
        if (row.asg.paper_id) pyForm.append("paper_id", row.asg.paper_id);
        pyForm.append("paper_title", paperTitleHint || row.asg.title);
        pyForm.append("persist", "false");
        pyForm.append("is_batch", "true");

        if (row.asg.paper_id) {
          const paperBoundaries = await fetchPaperGradeBoundaries(row.asg.paper_id);
          if (paperBoundaries) {
            pyForm.append("grade_boundaries", JSON.stringify(paperBoundaries));
          }
        }

        const enqRes = await fetch(
          `${PYTHON_BACKEND_URL}/api/corrections/grade-submission/enqueue`,
          { method: "POST", body: pyForm }
        );
        if (!enqRes.ok) {
          const errTxt = await enqRes.text().catch(() => "");
          return NextResponse.json(
            { error: errTxt || "Failed to submit batch grading." },
            { status: 502 }
          );
        }
        const enqData = (await enqRes.json()) as { job_id?: string };
        if (enqData?.job_id) {
          queued.push({ submission_id: row.sub.id, job_id: enqData.job_id });
          await withDbRetry(() =>
            db
              .update(studentSubmissions)
              .set({
                submission_status: "BATCH_PENDING",
                report_data: {
                  batch_job_id: enqData.job_id,
                  is_batch: true,
                  estimated_eta: "Within 24 hours",
                },
              })
              .where(eq(studentSubmissions.id, row.sub.id))
          );
        }
      }

      return NextResponse.json({
        ok: true,
        is_batch: true,
        queued_count: queued.length,
        queued,
        message: "Submitted for batch grading — your graded report will be ready within 24 hours.",
      });
    }

    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const emit = (event: string, data: Record<string, unknown>) => {
            try {
              controller.enqueue(
                encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
              );
            } catch {
              // stream already closed
            }
          };

          const keepaliveId = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            } catch {
              // stream already closed
            }
          }, 10000);

          const results: Array<{
            submission_id: string;
            student_name: string;
            ok: boolean;
            deferred?: boolean;
            error?: string;
          }> = [];

          try {
            for (let idx = 0; idx < targets.length; idx++) {
              if (request.signal.aborted) {
                emit("cancelled", {
                  graded_count: results.filter((r) => r.ok).length,
                  results,
                });
                controller.close();
                return;
              }

              const row = targets[idx];
              emit("batch_progress", {
                current: idx + 1,
                total: targets.length,
                submission_id: row.sub.id,
                student_name: row.sub.student_name,
              });

              try {
                await processOne(row, (stepIndex) => {
                  emit("step", {
                    stepIndex,
                    submission_id: row.sub.id,
                    student_name: row.sub.student_name,
                  });
                });

                results.push({
                  submission_id: row.sub.id,
                  student_name: row.sub.student_name,
                  ok: true,
                });
                emit("student_done", {
                  submission_id: row.sub.id,
                  student_name: row.sub.student_name,
                });
              } catch (err: unknown) {
                if (err instanceof DeferredHandoffError) {
                  await withDbRetry(() =>
                    db
                      .update(studentSubmissions)
                      .set({
                        submission_status: "DEFERRED_GRADING",
                        report_data: {
                          deferred_job_id: err.jobId,
                          is_deferred: true,
                          completed_questions: err.completedQuestions,
                        },
                      })
                      .where(eq(studentSubmissions.id, row.sub.id))
                  );
                  results.push({
                    submission_id: row.sub.id,
                    student_name: row.sub.student_name,
                    ok: false,
                    deferred: true,
                    error: "Still cooking — progress saved & auto-resuming in background.",
                  });
                  emit("student_deferred", {
                    submission_id: row.sub.id,
                    student_name: row.sub.student_name,
                    message: "Still cooking — progress saved & auto-resuming in background.",
                  });
                  continue;
                }
                if (request.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
                  emit("cancelled", {
                    graded_count: results.filter((r) => r.ok).length,
                    results,
                  });
                  controller.close();
                  return;
                }
                const message = err instanceof Error ? err.message : "Grading failed";
                results.push({
                  submission_id: row.sub.id,
                  student_name: row.sub.student_name,
                  ok: false,
                  error: message,
                });
                emit("student_error", {
                  submission_id: row.sub.id,
                  student_name: row.sub.student_name,
                  error: message,
                });
              }
            }

            const succeeded = results.filter((r) => r.ok).length;
            const deferred = results.filter((r) => !r.ok && r.deferred);
            const failed = results.filter((r) => !r.ok && !r.deferred);
            await finalizeCreditsAndNotification(succeeded);

            if (succeeded === 0 && deferred.length === 0 && failed.length > 0) {
              emit("error", {
                error: failed[0].error || "Grading failed",
                failed,
                results,
              });
            } else {
              emit("complete", {
                graded_count: succeeded,
                deferred_count: deferred.length,
                deferred,
                failed_count: failed.length,
                failed,
                cached_questions: activeCache,
                results,
              });
            }
          } catch (err: unknown) {
            emit("error", {
              error: err instanceof Error ? err.message : "Failed to run AI grading.",
            });
          } finally {
            clearInterval(keepaliveId);
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const results: Array<{ submission_id: string; student_name: string; ok: boolean; error?: string }> = [];

    for (const row of targets) {
      try {
        await processOne(row);
        results.push({
          submission_id: row.sub.id,
          student_name: row.sub.student_name,
          ok: true,
        });
      } catch (err: unknown) {
        results.push({
          submission_id: row.sub.id,
          student_name: row.sub.student_name,
          ok: false,
          error: err instanceof Error ? err.message : "Grading failed",
        });
      }
    }

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);
    await finalizeCreditsAndNotification(succeeded);

    if (succeeded === 0 && failed.length > 0) {
      return NextResponse.json({ error: failed[0].error, results }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      graded_count: succeeded,
      failed_count: failed.length,
      cached_questions: activeCache,
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to run AI grading.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
