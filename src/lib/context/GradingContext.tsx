"use client";

import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { useToast } from "@/lib/context/NotificationContext";
import { FailedSubmissionItem, GradingAgentRun } from "@/components/grading/GradingAgentProgress";

interface StartSingleParams {
  submissionId: string;
  studentName: string;
  assignmentId?: string;
  assignmentTitle: string;
  assignmentType: string;
  hasQuestionCache: boolean;
  paperTitle?: string;
  onComplete?: () => void | Promise<void>;
}

interface StartBatchParams {
  assignmentId: string;
  assignmentTitle: string;
  assignmentType: string;
  hasQuestionCache: boolean;
  totalPending: number;
  paperTitle?: string;
  onComplete?: () => void | Promise<void>;
}

interface GradingContextValue {
  agentRun: GradingAgentRun | null;
  gradingRowId: string | null;
  gradingAssignmentId: string | null;
  startSingleGrading: (params: StartSingleParams) => Promise<void>;
  startBatchGrading: (params: StartBatchParams) => Promise<void>;
  retryFailedSubmissions: (onComplete?: () => void | Promise<void>) => Promise<void>;
  cancelGrading: () => void;
  dismissAgentRun: () => void;
}

const GradingContext = createContext<GradingContextValue | null>(null);

function buildSteps(assignmentType: string, hasQuestionCache: boolean): string[] {
  if (assignmentType === "pastpaper") {
    return [
      "Read submission & candidate metadata",
      "Load mapped past paper & mark scheme",
      "Extract & evaluate student answers",
      "Analyze mistakes & assign marks",
      "Save diagnostic report & update queue",
    ];
  }
  return [
    "Read submission & candidate metadata",
    hasQuestionCache ? "Load cached question map" : "Detect & cache question origins",
    "Match questions to official mark schemes",
    "Evaluate workings & extract mistakes",
    "Save diagnostic report & update queue",
  ];
}

export function GradingProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const [agentRun, setAgentRun] = useState<GradingAgentRun | null>(null);
  const [gradingRowId, setGradingRowId] = useState<string | null>(null);
  const [gradingAssignmentId, setGradingAssignmentId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const stepStartRef = useRef<number>(0);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCompleteRef = useRef<(() => void | Promise<void>) | undefined>(undefined);

  const clearDismissTimer = () => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  };

  const runStreamRequest = useCallback(
    async (opts: {
      payload: Record<string, unknown>;
      initialRun: GradingAgentRun;
      rowId: string | null;
      assignmentId: string | null;
      successTitle: string;
      onComplete?: () => void | Promise<void>;
    }) => {
      clearDismissTimer();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      onCompleteRef.current = opts.onComplete;

      setGradingRowId(opts.rowId);
      setGradingAssignmentId(opts.assignmentId);
      stepStartRef.current = Date.now();
      setAgentRun(opts.initialRun);

      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/grading/run", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({ ...opts.payload, stream: true }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Grading failed (${res.status})`);
        }

        if (!res.body) {
          throw new Error("Streaming response unavailable.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        let terminalEventSeen = false;

        const processBlock = async (block: string) => {
          if (!block.trim()) return;
          let eventName = "message";
          let dataStr = "";
          for (const line of block.split("\n")) {
            if (line.startsWith(":")) continue;
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) return;
          let data: Record<string, any> = {};
          try {
            data = JSON.parse(dataStr);
          } catch {
            return;
          }

          if (eventName === "batch_progress") {
            stepStartRef.current = Date.now();
            setAgentRun((prev) =>
              prev
                ? {
                    ...prev,
                    batchCurrent: Number(data.current || 1),
                    batchTotal: Number(data.total || prev.batchTotal || 1),
                    currentStudent: String(data.student_name || ""),
                    activeStep: 0,
                    stepDurations: {},
                  }
                : null
            );
          } else if (eventName === "step") {
            const nextStep = Number(data.stepIndex ?? 0);
            const now = Date.now();
            const prevDuration = now - stepStartRef.current;
            stepStartRef.current = now;

            setAgentRun((prev) => {
              if (!prev) return null;
              const updatedDurations = { ...prev.stepDurations };
              if (nextStep > prev.activeStep) {
                updatedDurations[prev.activeStep] = prevDuration;
              }
              return {
                ...prev,
                activeStep: nextStep,
                stepDurations: updatedDurations,
              };
            });
          } else if (eventName === "student_deferred") {
            const deferredEntry: FailedSubmissionItem = {
              submission_id: String(data.submission_id || ""),
              student_name: String(data.student_name || "Student"),
              error: String(data.message || "Still cooking — progress saved & auto-resuming in background."),
            };
            setAgentRun((prev) =>
              prev
                ? {
                    ...prev,
                    deferredItems: [...(prev.deferredItems || []), deferredEntry],
                  }
                : null
            );
          } else if (eventName === "student_error") {
            const failedEntry: FailedSubmissionItem = {
              submission_id: String(data.submission_id || ""),
              student_name: String(data.student_name || "Student"),
              error: String(data.error || "Grading failed"),
            };
            setAgentRun((prev) =>
              prev
                ? {
                    ...prev,
                    failedItems: [...(prev.failedItems || []), failedEntry],
                  }
                : null
            );
          } else if (eventName === "cancelled") {
            terminalEventSeen = true;
            const now = Date.now();
            setAgentRun((prev) =>
              prev ? { ...prev, status: "cancelled", finishedAt: now } : null
            );
            toast.info("Grading Cancelled", "Stopped remaining submissions.");
            await onCompleteRef.current?.();
          } else if (eventName === "error") {
            terminalEventSeen = true;
            const errMsg = String(data.error || "AI grading failed.");
            const failedList = Array.isArray(data.failed)
              ? (data.failed as FailedSubmissionItem[])
              : undefined;
            setAgentRun((prev) =>
              prev
                ? {
                    ...prev,
                    status: "error",
                    errorMessage: errMsg,
                    failedItems: failedList?.length ? failedList : prev.failedItems,
                    finishedAt: Date.now(),
                  }
                : null
            );
            toast.error("Grading Error", errMsg);
          } else if (eventName === "complete") {
            terminalEventSeen = true;
            const now = Date.now();
            const finalStepDur = now - stepStartRef.current;
            const gradedCount = Number(data.graded_count || 0);
            const deferredList = Array.isArray(data.deferred)
              ? (data.deferred as FailedSubmissionItem[])
              : [];
            const failedList = Array.isArray(data.failed)
              ? (data.failed as FailedSubmissionItem[])
              : [];

            setAgentRun((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                activeStep: prev.steps.length - 1,
                status: "done",
                finishedAt: now,
                gradedCount,
                deferredItems: deferredList.length ? deferredList : prev.deferredItems,
                failedItems: failedList,
                stepDurations: {
                  ...prev.stepDurations,
                  [prev.steps.length - 1]: finalStepDur,
                },
              };
            });

            if (failedList.length > 0) {
              toast.warning(
                "Grading Finished with Errors",
                `Graded ${gradedCount} submission(s); ${failedList.length} failed.`,
                { persist: true, link: "/dashboard/grading" }
              );
            } else if (deferredList.length > 0) {
              toast.info(
                "Still Cooking in Background",
                `${deferredList.length} submission(s) saved progress & auto-resuming once models recover.`,
                { persist: true, link: "/dashboard/grading" }
              );
            } else {
              toast.success(
                opts.successTitle,
                `Graded ${gradedCount} submission(s) for ${opts.initialRun.title}.`,
                { persist: true, link: "/dashboard/grading" }
              );
              dismissTimerRef.current = setTimeout(() => {
                setAgentRun(null);
              }, 2600);
            }

            await onCompleteRef.current?.();
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() || "";

          for (const block of blocks) {
            await processBlock(block);
          }
        }

        if (buffer.trim()) {
          await processBlock(buffer);
        }

        if (!terminalEventSeen && !controller.signal.aborted) {
          setAgentRun((prev) =>
            prev && prev.status === "running"
              ? {
                  ...prev,
                  status: "error",
                  errorMessage: "Connection closed before grading finished. Check the queue to see if results were saved.",
                  finishedAt: Date.now(),
                }
              : prev
          );
          await onCompleteRef.current?.();
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          setAgentRun((prev) =>
            prev ? { ...prev, status: "cancelled", finishedAt: Date.now() } : null
          );
          await onCompleteRef.current?.();
        } else {
          const msg =
            err instanceof Error ? err.message : "Could not connect to Python grading engine.";
          setAgentRun((prev) =>
            prev ? { ...prev, status: "error", errorMessage: msg, finishedAt: Date.now() } : null
          );
          toast.error("Grading Error", msg);
        }
      } finally {
        setGradingRowId(null);
        setGradingAssignmentId(null);
        abortRef.current = null;
      }
    },
    [toast]
  );

  const startSingleGrading = useCallback(
    async (params: StartSingleParams) => {
      const steps = buildSteps(params.assignmentType, params.hasQuestionCache);
      await runStreamRequest({
        payload: {
          submission_id: params.submissionId,
          paper_title: params.paperTitle || params.assignmentTitle,
        },
        rowId: params.submissionId,
        assignmentId: null,
        successTitle: "AI Grading Complete",
        onComplete: params.onComplete,
        initialRun: {
          id: `run_${Date.now()}`,
          title: params.studentName,
          subtitle: params.assignmentTitle,
          steps,
          activeStep: 0,
          status: "running",
          startedAt: Date.now(),
          stepDurations: {},
          retryContext: {
            assignmentId: params.assignmentId,
            assignmentTitle: params.assignmentTitle,
            assignmentType: params.assignmentType,
            hasQuestionCache: params.hasQuestionCache,
            paperTitle: params.paperTitle,
          },
        },
      });
    },
    [runStreamRequest]
  );

  const startBatchGrading = useCallback(
    async (params: StartBatchParams) => {
      const steps = buildSteps(params.assignmentType, params.hasQuestionCache);
      await runStreamRequest({
        payload: {
          assignment_id: params.assignmentId,
          paper_title: params.paperTitle || params.assignmentTitle,
        },
        rowId: null,
        assignmentId: params.assignmentId,
        successTitle: "Batch Grading Complete",
        onComplete: params.onComplete,
        initialRun: {
          id: `run_${Date.now()}`,
          title: params.assignmentTitle,
          subtitle: `Batch · ${params.totalPending} pending`,
          steps,
          activeStep: 0,
          status: "running",
          startedAt: Date.now(),
          stepDurations: {},
          batchCurrent: 1,
          batchTotal: params.totalPending,
          failedItems: [],
          retryContext: {
            assignmentId: params.assignmentId,
            assignmentTitle: params.assignmentTitle,
            assignmentType: params.assignmentType,
            hasQuestionCache: params.hasQuestionCache,
            paperTitle: params.paperTitle,
          },
        },
      });
    },
    [runStreamRequest]
  );

  const retryFailedSubmissions = useCallback(
    async (onComplete?: () => void | Promise<void>) => {
      if (!agentRun?.failedItems?.length || !agentRun.retryContext) return;
      const ctx = agentRun.retryContext;
      const ids = agentRun.failedItems.map((f) => f.submission_id).filter(Boolean);
      if (ids.length === 0) return;

      const steps = buildSteps(ctx.assignmentType, ctx.hasQuestionCache);
      await runStreamRequest({
        payload: {
          submission_ids: ids,
          assignment_id: ctx.assignmentId,
          paper_title: ctx.paperTitle || ctx.assignmentTitle,
        },
        rowId: ids.length === 1 ? ids[0] : null,
        assignmentId: ctx.assignmentId || null,
        successTitle: "Retry Grading Complete",
        onComplete: onComplete || onCompleteRef.current,
        initialRun: {
          id: `retry_${Date.now()}`,
          title: ctx.assignmentTitle,
          subtitle: `Retrying ${ids.length} failed`,
          steps,
          activeStep: 0,
          status: "running",
          startedAt: Date.now(),
          stepDurations: {},
          batchCurrent: 1,
          batchTotal: ids.length,
          failedItems: [],
          retryContext: ctx,
        },
      });
    },
    [agentRun, runStreamRequest]
  );

  const cancelGrading = useCallback(() => {
    clearDismissTimer();
    abortRef.current?.abort();
  }, []);

  const dismissAgentRun = useCallback(() => {
    clearDismissTimer();
    setAgentRun(null);
  }, []);

  return (
    <GradingContext.Provider
      value={{
        agentRun,
        gradingRowId,
        gradingAssignmentId,
        startSingleGrading,
        startBatchGrading,
        retryFailedSubmissions,
        cancelGrading,
        dismissAgentRun,
      }}
    >
      {children}
    </GradingContext.Provider>
  );
}

export function useGrading() {
  const ctx = useContext(GradingContext);
  if (!ctx) {
    throw new Error("useGrading must be used within a GradingProvider");
  }
  return ctx;
}
