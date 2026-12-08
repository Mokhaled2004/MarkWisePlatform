"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CohortItem } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";

interface CohortRosterModalProps {
  cohort: CohortItem | null;
  onClose: () => void;
}

interface RosterStudent {
  id: string;
  name: string;
  email: string;
  joined: string;
  avg_percentage: number;
  grade: string;
  submissions_count: number;
}

export function CohortRosterModal({ cohort, onClose }: CohortRosterModalProps) {
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!cohort) return;
    let cancelled = false;
    async function loadRoster() {
      setIsLoading(true);
      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch(`/api/students?cohort_id=${encodeURIComponent(cohort!.id)}`, {
          headers,
        });
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data.students) ? data.students : [];
        if (!cancelled) {
          setStudents(
            list.map((s: any) => ({
              id: String(s.id || s.name),
              name: String(s.name || s.full_name || "Student"),
              email: String(s.email || s.candidate_number || "—"),
              joined: s.joined_at
                ? new Date(s.joined_at).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : "Enrolled",
              avg_percentage: Number(s.avg_percentage ?? 0),
              grade: String(s.latest_grade || s.grade || "—"),
              submissions_count: Number(s.submissions_count ?? 0),
            }))
          );
        }
      } catch {
        if (!cancelled) setStudents([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadRoster();
    return () => {
      cancelled = true;
    };
  }, [cohort]);

  if (!cohort) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className="relative w-full max-w-2xl bg-surface border border-border rounded-3xl p-6 sm:p-8 shadow-2xl z-50 space-y-6 max-h-[85vh] flex flex-col"
        >
          <div className="flex items-center justify-between pb-4 border-b border-border/80">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                Class Roster
              </span>
              <h3 className="text-xl font-extrabold text-foreground mt-1">
                {cohort.name}
              </h3>
              <p className="text-xs text-muted">
                {cohort.students_count} enrolled students • Code:{" "}
                <span className="font-mono font-bold text-foreground">{cohort.class_code}</span>
              </p>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-background border border-border text-muted hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-y-auto thin-scrollbar">
            {isLoading ? (
              <div className="py-12 flex justify-center">
                <CatLoader size="md" text="Loading enrolled students..." />
              </div>
            ) : students.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted">
                No students enrolled in this cohort yet. Share join code{" "}
                <span className="font-mono font-bold text-foreground">{cohort.class_code}</span>.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted font-bold uppercase tracking-wider text-[10px]">
                    <th className="pb-3 pl-2">Student</th>
                    <th className="pb-3">Joined Date</th>
                    <th className="pb-3">Average Score</th>
                    <th className="pb-3 pr-2 text-right">Submissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {students.map((student) => (
                    <tr key={student.id} className="hover:bg-background/60 transition-colors">
                      <td className="py-3.5 pl-2">
                        <div className="font-bold text-foreground">{student.name}</div>
                        <div className="text-[10px] text-muted">{student.email}</div>
                      </td>
                      <td className="py-3.5 text-muted">{student.joined}</td>
                      <td className="py-3.5 font-extrabold text-foreground">
                        {student.submissions_count > 0 ? (
                          <>
                            {Math.round(student.avg_percentage)}%{" "}
                            <span className="text-success font-bold text-[11px]">
                              ({student.grade})
                            </span>
                          </>
                        ) : (
                          <span className="text-muted font-normal">No graded papers</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-2 text-right font-bold text-foreground">
                        {student.submissions_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-border/80 text-xs">
            <span className="text-muted">Showing {students.length} enrolled students</span>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-background border border-border font-bold text-foreground hover:bg-surface cursor-pointer"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
