"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";

interface StudentPreview {
  id: string;
  name: string;
  avatar_url?: string | null;
}

function StudentAvatarStack({
  students,
  totalCount,
}: {
  students: StudentPreview[];
  totalCount: number;
}) {
  const displayCount = Math.min(3, Math.max(students.length, Math.min(totalCount, 3)));
  const remaining = totalCount - displayCount;
  const fourthStudent = students[3];
  const fourthInitial = fourthStudent?.name?.trim()?.charAt(0)?.toUpperCase() || "M";

  if (totalCount === 0 && students.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center -space-x-2.5 shrink-0">
      {Array.from({ length: displayCount }).map((_, idx) => {
        const student = students[idx];
        const studentName = student?.name || `Student ${idx + 1}`;
        const initial = studentName.trim().charAt(0).toUpperCase() || "S";
        return (
          <div
            key={student?.id || idx}
            title={studentName}
            className="relative w-8 h-8 rounded-full ring-2 ring-surface bg-secondary-light text-secondary font-extrabold text-xs flex items-center justify-center overflow-hidden shadow-2xs transition-transform duration-200 group-hover:translate-x-0.5"
          >
            {student?.avatar_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={student.avatar_url}
                alt={studentName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>
        );
      })}

      {(remaining > 0 || students.length >= 4) && (
        <div
          title={remaining > 1 ? `${remaining} more students` : fourthStudent?.name || "Student"}
          className="relative w-8 h-8 rounded-full ring-2 ring-surface bg-secondary text-white flex items-center justify-center text-[11px] font-extrabold shadow-2xs"
        >
          {remaining > 1 ? `+${remaining}` : fourthInitial}
        </div>
      )}
    </div>
  );
}

export function StudentsCohortsKpiCard() {
  const { isTeacher, role } = useAuth();
  const { cohorts, activeCohort, activeCohortId, isLoading } = useCohort();
  const isStudent = !isTeacher && role === "student";

  const [openTasks, setOpenTasks] = useState<number>(0);
  const [tasksLoading, setTasksLoading] = useState<boolean>(false);
  const [studentPreviews, setStudentPreviews] = useState<StudentPreview[]>([]);

  const fetchStudentTasks = useCallback(async () => {
    if (!isStudent) return;
    try {
      setTasksLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/assignments?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.assignments) ? data.assignments : [];
        setOpenTasks(list.filter((a: { is_active?: boolean }) => a.is_active !== false).length);
      }
    } catch {
      // ignore
    } finally {
      setTasksLoading(false);
    }
  }, [activeCohortId, isStudent]);

  const fetchStudentPreviews = useCallback(async () => {
    if (isStudent) return;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/students?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.students) ? data.students : [];
        setStudentPreviews(
          list.map((s: { id: string; name: string; avatar_url?: string | null }) => ({
            id: s.id,
            name: s.name,
            avatar_url: s.avatar_url || null,
          }))
        );
      }
    } catch {
      // ignore
    }
  }, [activeCohortId, isStudent]);

  useEffect(() => {
    fetchStudentTasks();
    fetchStudentPreviews();
  }, [fetchStudentTasks, fetchStudentPreviews]);

  if (isStudent) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.2, delay: 0.05 }}
        className="h-full"
      >
        <Link
          href="/dashboard/exams"
          className="group relative flex flex-col justify-between h-full min-h-[156px] rounded-3xl bg-surface border border-border p-5 shadow-xs hover:border-secondary/40 hover:shadow-md hover:shadow-secondary/5 transition-all overflow-hidden"
        >
          <div className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-secondary/8 blur-xl group-hover:bg-secondary/15 transition-colors" />

          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-2xl bg-secondary-light border border-secondary/15 flex items-center justify-center text-secondary shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <div>
                <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                  Open Tasks
                </span>
                <span className="text-[10px] text-muted/80">Exams &amp; Practice</span>
              </div>
            </div>

            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-secondary text-white">
              {tasksLoading ? "Syncing" : `${openTasks} Active`}
            </span>
          </div>

          <div className="relative z-10 my-2.5">
            <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
              {tasksLoading ? "—" : openTasks}
              <span className="text-sm font-bold text-muted ml-1.5">
                {openTasks === 1 ? "Task" : "Tasks"}
              </span>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] font-semibold">
            <span className="text-muted truncate">
              {openTasks > 0 ? "Ready to submit" : "No open tasks"}
            </span>
            <span className="text-secondary font-bold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform shrink-0">
              Open &rarr;
            </span>
          </div>
        </Link>
      </motion.div>
    );
  }

  const totalClasses = cohorts.length;
  const totalStudents = cohorts.reduce((acc, c) => acc + (c.students_count || 0), 0);
  const studentsCount = activeCohort ? activeCohort.students_count : totalStudents;
  const activeShare =
    totalStudents > 0 ? Math.round((studentsCount / totalStudents) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, delay: 0.05 }}
      className="h-full"
    >
      <Link
        href="/dashboard/students"
        className="group relative flex flex-col justify-between h-full min-h-[156px] rounded-3xl bg-surface border border-border p-5 shadow-xs hover:border-secondary/40 hover:shadow-md hover:shadow-secondary/5 transition-all overflow-hidden"
      >
        <div className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 rounded-full bg-secondary/8 blur-xl group-hover:bg-secondary/15 transition-colors" />

        {/* Header */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-2xl bg-secondary-light border border-secondary/15 flex items-center justify-center text-secondary shrink-0">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </div>
            <div>
              <span className="text-[11px] font-bold text-muted uppercase tracking-wider block">
                {activeCohort ? "Class Roster" : "Total Students"}
              </span>
              <span className="text-[10px] text-muted/80">
                {activeCohort
                  ? activeCohort.name
                  : `${totalClasses} active ${totalClasses === 1 ? "cohort" : "cohorts"}`}
              </span>
            </div>
          </div>

          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-secondary text-white shrink-0">
            {isLoading
              ? "Syncing"
              : activeCohort
              ? activeCohort.subject_code
              : `${totalClasses} ${totalClasses === 1 ? "Class" : "Classes"}`}
          </span>
        </div>

        {/* Middle: Big Metric + Overlapping Student Avatar Stack */}
        <div className="relative z-10 my-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-3xl font-black tracking-tight text-foreground tabular-nums leading-none">
              {isLoading ? "—" : studentsCount}
              <span className="text-sm font-bold text-muted ml-1.5">
                {studentsCount === 1 ? "Student" : "Students"}
              </span>
            </div>

            {!isLoading && (
              <StudentAvatarStack students={studentPreviews} totalCount={studentsCount} />
            )}
          </div>

          <div className="h-1.5 w-full rounded-full bg-muted-light overflow-hidden">
            <div
              className="h-full rounded-full bg-secondary transition-all duration-500"
              style={{
                width: isLoading
                  ? "30%"
                  : studentsCount > 0
                  ? `${activeCohort ? Math.max(15, activeShare) : 100}%`
                  : "12%",
              }}
            />
          </div>
        </div>

        {/* Footer CTA */}
        <div className="relative z-10 flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] font-semibold">
          <span className="text-muted truncate">
            {isLoading
              ? "Loading..."
              : studentsCount > 0
              ? activeCohort
                ? "In this cohort"
                : "Across all classes"
              : "Add students"}
          </span>
          <span className="text-secondary font-bold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform shrink-0">
            Roster &rarr;
          </span>
        </div>
      </Link>
    </motion.div>
  );
}
