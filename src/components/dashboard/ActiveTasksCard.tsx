"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";

interface AssignmentItem {
  id: string;
  access_code: string;
  title: string;
  type?: string | null;
  deadline?: string | null;
  is_active?: boolean;
  submissions_count?: number;
}

type TaskFilter = "all" | "exams" | "classified";

function isExamType(type?: string | null): boolean {
  const t = (type || "").toLowerCase();
  return t === "exam" || t === "quiz";
}

function isClassifiedType(type?: string | null): boolean {
  const t = (type || "").toLowerCase();
  return t === "classified" || t === "pastpaper" || t === "classified_pastpaper";
}

function formatDeadline(iso?: string | null): string {
  if (!iso) return "No deadline";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No deadline";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatTaskBadge(type?: string | null): string {
  const t = (type || "").toLowerCase();
  if (t === "quiz") return "Quiz";
  if (t === "exam") return "Exam";
  if (t === "pastpaper") return "Paper";
  return "Classified";
}

export function ActiveTasksCard() {
  const { isTeacher, role } = useAuth();
  const { activeCohortId } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [tasks, setTasks] = useState<AssignmentItem[]>([]);
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchTasks = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/assignments?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const list: AssignmentItem[] = Array.isArray(data.assignments) ? data.assignments : [];
        setTasks(list.filter((t) => t.is_active !== false));
      }
    } catch {
      // keep previous state on transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== "undefined") {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (filter === "exams") return isExamType(t.type);
      if (filter === "classified") return isClassifiedType(t.type);
      return true;
    });
  }, [tasks, filter]);

  const visibleTasks = filteredTasks.slice(0, 2);

  const manageHref =
    filter === "classified"
      ? "/dashboard/classified"
      : filter === "exams"
      ? "/dashboard/exams"
      : visibleTasks[0] && isClassifiedType(visibleTasks[0].type)
      ? "/dashboard/classified"
      : "/dashboard/exams";

  const manageLabel =
    filter === "classified"
      ? "All Classified →"
      : filter === "exams"
      ? "All Exams →"
      : "Manage →";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: 0.08 }}
      className="h-48 shrink-0 rounded-3xl bg-surface border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between overflow-hidden"
    >
      {/* Header + Filter Pills */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-full bg-background border border-border">
          {(
            [
              { id: "all", label: "All" },
              { id: "exams", label: "Exams" },
              { id: "classified", label: "Classified" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                  active
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <Link
          href={manageHref}
          className="text-[11px] font-bold text-primary hover:underline shrink-0"
        >
          {manageLabel}
        </Link>
      </div>

      {/* Task list */}
      <div className="flex-1 flex flex-col justify-center space-y-2 mt-2 min-h-0">
        {isLoading ? (
          <div className="space-y-2">
            <div className="h-10 rounded-xl bg-muted-light/70 animate-pulse" />
            <div className="h-10 rounded-xl bg-muted-light/70 animate-pulse" />
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="text-center py-2">
            <p className="text-xs font-semibold text-foreground">
              No active {filter === "all" ? "tasks" : filter}
            </p>
            <p className="text-[11px] text-muted mt-0.5">
              {filter === "classified"
                ? "Create a classified or past-paper dropzone."
                : "Create an exam or quiz to collect scripts."}
            </p>
          </div>
        ) : (
          visibleTasks.map((task) => {
            const itemHref = isClassifiedType(task.type)
              ? "/dashboard/classified"
              : "/dashboard/exams";

            return (
              <div
                key={task.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-background border border-border/70 hover:border-primary/30 transition-colors"
              >
                <Link href={itemHref} className="min-w-0 flex-1 group">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
                      {task.title}
                    </span>
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-secondary-light text-secondary shrink-0">
                      {formatTaskBadge(task.type)}
                    </span>
                  </div>
                  <span className="text-[10px] text-muted block">
                    Due {formatDeadline(task.deadline)}
                    {!isStudent && typeof task.submissions_count === "number"
                      ? ` · ${task.submissions_count} submitted`
                      : ""}
                  </span>
                </Link>

                {isStudent ? (
                  <Link
                    href={`/submit/${encodeURIComponent(task.access_code)}`}
                    className="px-2.5 py-1 rounded-full bg-secondary text-white text-[10px] font-bold hover:bg-secondary-hover transition-colors shrink-0"
                  >
                    Submit
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopyCode(task.access_code)}
                    title="Copy access code"
                    className="px-2 py-1 rounded-full bg-surface border border-border text-[10px] font-mono font-bold text-foreground hover:border-primary/40 hover:text-primary transition-colors cursor-pointer shrink-0"
                  >
                    {copiedCode === task.access_code ? "Copied" : task.access_code}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </motion.div>
  );
}
