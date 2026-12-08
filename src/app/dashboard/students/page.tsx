"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useCohort } from "@/lib/context/CohortContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown } from "@/components/ui/RoundedDropdown";
import { BatchAddStudentsModal } from "@/components/students/BatchAddStudentsModal";
import { StudentAnalysisModal } from "@/components/students/StudentAnalysisModal";

interface StudentItem {
  id: string;
  name: string;
  email?: string | null;
  candidate_number?: string | null;
  school_id?: string | null;
  school_name?: string | null;
  cohort_id?: string | null;
  cohort_name?: string | null;
  submissions_count: number;
  average_score: number;
  last_active: string;
}

export default function StudentsPage() {
  const { activeCohort, activeCohortId } = useCohort();
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("ALL");
  const [schoolsList, setSchoolsList] = useState<Array<{ id: string; name: string }>>([]);
  const [viewMode, setViewMode] = useState<"cards" | "table">("table");
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [analyzeStudent, setAnalyzeStudent] = useState<StudentItem | null>(null);

  const fetchStudents = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const url = activeCohortId
        ? `/api/students?cohort_id=${encodeURIComponent(activeCohortId)}`
        : `/api/students`;

      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(url, { headers });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load students");
      }

      setStudents(data.students || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching students");
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId]);

  useEffect(() => {
    fetchStudents();
    fetch("/api/schools")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.schools) setSchoolsList(d.schools);
      })
      .catch(() => {});
  }, [fetchStudents]);

  const filteredStudents = students.filter((s) => {
    const matchesSchool =
      schoolFilter === "ALL" ||
      (schoolFilter === "NONE" ? !s.school_id : s.school_id === schoolFilter);
    if (!matchesSchool) return false;
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.candidate_number && s.candidate_number.toLowerCase().includes(q)) ||
      (s.email && s.email.toLowerCase().includes(q)) ||
      (s.cohort_name && s.cohort_name.toLowerCase().includes(q)) ||
      (s.school_name && s.school_name.toLowerCase().includes(q))
    );
  });

  const totalSubmissions = students.reduce((sum, s) => sum + s.submissions_count, 0);

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      
      {/* Top Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Students &amp; Candidates
          </h1>
          <p className="text-sm text-muted mt-1">
            Track student enrolment, candidate numbers, and submission activity across your cohorts.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          {activeCohort && (
            <span className="h-10 px-4 rounded-full bg-surface border border-border text-xs font-bold text-muted shadow-2xs flex items-center gap-1">
              Cohort: <strong className="text-foreground">{activeCohort.name}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={() => setBatchModalOpen(true)}
            className="h-10 px-5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 flex items-center gap-2 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
            </svg>
            <span>Batch Add Students</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
            Total Students
          </span>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {students.length}
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            {activeCohort ? `In ${activeCohort.name}` : "Across all classes"}
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
            Total Submissions
          </span>
          <div className="text-xl sm:text-2xl font-black text-primary">
            {totalSubmissions}
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            Homework papers received
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
            Active Candidates
          </span>
          <div className="text-xl sm:text-2xl font-black text-emerald-600">
            {students.filter((s) => s.submissions_count > 0).length}
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            Turned in at least 1 paper
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl bg-surface border border-border shadow-xs">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider block mb-1">
            Average Submissions / Student
          </span>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {students.length > 0 ? (totalSubmissions / students.length).toFixed(1) : "0"}
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            Participation rate
          </p>
        </div>
      </div>

      {/* Search Bar + Controls */}
      {students.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto flex-1">
            <div className="relative max-w-sm w-full">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name or candidate number..."
                className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary focus:ring-1 focus:ring-secondary/20 outline-hidden transition-all shadow-2xs"
              />
            </div>

            {schoolsList.length > 0 && (
              <div className="w-full sm:w-56">
                <RoundedDropdown
                  value={schoolFilter}
                  onChange={setSchoolFilter}
                  options={[
                    { value: "ALL", label: "All Schools" },
                    { value: "NONE", label: "No School" },
                    ...schoolsList.map((sch) => ({ value: sch.id, label: sch.name })),
                  ]}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <span className="text-xs font-bold text-muted">
              {filteredStudents.length} {filteredStudents.length === 1 ? "Student" : "Students"}
            </span>

            {/* Layout Toggle: Cards vs Table */}
            <div className="flex items-center h-10 bg-surface border border-border rounded-full p-1 gap-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                  viewMode === "cards"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
                title="Grid Card View"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                  viewMode === "table"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
                title="Table List View"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main List Area */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center">
          <CatLoader size="md" text="Loading student directory..." />
        </div>
      ) : error ? (
        <div className="p-6 rounded-3xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium text-center">
          {error}
        </div>
      ) : students.length === 0 ? (
        <div className="p-12 rounded-4xl bg-surface border border-border/80 shadow-xs text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-secondary-light text-secondary flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-extrabold text-foreground mb-1">
            No students found
          </h3>
          <p className="text-xs text-muted mb-6 leading-relaxed">
            Students who join your cohorts via invite code or submit assignments will appear here automatically.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => setBatchModalOpen(true)}
              className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md inline-flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              <span>Batch Add Students</span>
            </button>
            <Link
              href="/dashboard/cohorts"
              className="px-6 py-2.5 rounded-full bg-surface-hover hover:bg-border border border-border text-foreground text-xs font-bold transition-all inline-flex items-center gap-2 cursor-pointer"
            >
              <span>View Cohort Codes</span>
              <span className="text-primary font-black text-sm">&rarr;</span>
            </Link>
          </div>
        </div>
      ) : viewMode === "table" ? (
        /* ==================== TABLE LAYOUT ==================== */
        <div className="overflow-hidden rounded-3xl bg-surface border border-border shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-hover/80 border-b border-border text-[11px] font-bold text-muted uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-5">Student</th>
                  <th className="py-3.5 px-4">Candidate #</th>
                  <th className="py-3.5 px-4">Cohort</th>
                  <th className="py-3.5 px-4">Submissions</th>
                  <th className="py-3.5 px-4">Last Activity</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Analysis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredStudents.map((s) => {
                  const initial = s.name.charAt(0).toUpperCase() || "S";
                  const hasSubmissions = s.submissions_count > 0;

                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-surface-hover/50 transition-colors group"
                    >
                      {/* Student info */}
                      <td className="py-3.5 px-5 min-w-[200px]">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-secondary text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                            {initial}
                          </div>
                          <div>
                            <div className="font-extrabold text-foreground group-hover:text-primary transition-colors">
                              {s.name}
                            </div>
                            {s.email && (
                              <div className="text-[11px] text-muted">{s.email}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Candidate # */}
                      <td className="py-3.5 px-4 font-mono text-xs text-foreground">
                        {s.candidate_number ? (
                          <span className="px-2 py-0.5 rounded-md bg-surface-hover border border-border text-foreground font-semibold">
                            {s.candidate_number}
                          </span>
                        ) : (
                          <span className="text-muted/60">—</span>
                        )}
                      </td>

                      {/* Cohort */}
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-secondary text-secondary-foreground text-[10px] font-bold">
                          {s.cohort_name || "Enrolled"}
                        </span>
                      </td>

                      {/* Submissions count */}
                      <td className="py-3.5 px-4 font-extrabold text-foreground whitespace-nowrap">
                        <span className={hasSubmissions ? "text-primary" : "text-muted"}>
                          {s.submissions_count} {s.submissions_count === 1 ? "paper" : "papers"}
                        </span>
                      </td>

                      {/* Last Activity */}
                      <td className="py-3.5 px-4 text-muted whitespace-nowrap">
                        {new Date(s.last_active).toLocaleDateString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                            hasSubmissions
                              ? "bg-emerald-500/15 text-emerald-600"
                              : "bg-surface-hover text-muted border border-border"
                          }`}
                        >
                          {hasSubmissions ? "Active" : "Enrolled"}
                        </span>
                      </td>

                      {/* Analyze Student */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setAnalyzeStudent(s)}
                          className="px-3.5 py-1.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-[11px] font-bold shadow-2xs transition-all cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                          </svg>
                          <span>Analyze Student</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ==================== CARD GRID LAYOUT ==================== */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredStudents.map((s) => {
            const initial = s.name.charAt(0).toUpperCase() || "S";
            const hasSubmissions = s.submissions_count > 0;

            return (
              <div
                key={s.id}
                className="p-6 rounded-3xl bg-surface border border-border/80 hover:border-primary/50 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span className="px-2.5 py-0.5 rounded-full bg-secondary text-secondary-foreground text-[10px] font-bold truncate max-w-[150px]">
                      {s.cohort_name || "Enrolled"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                        hasSubmissions
                          ? "bg-emerald-500/15 text-emerald-600"
                          : "bg-surface-hover text-muted border border-border"
                      }`}
                    >
                      {hasSubmissions ? "Active" : "Enrolled"}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-secondary text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                      {initial}
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-foreground tracking-tight line-clamp-1">
                        {s.name}
                      </h3>
                      {s.candidate_number ? (
                        <p className="text-xs text-muted font-mono">
                          ID: {s.candidate_number}
                        </p>
                      ) : (
                        <p className="text-xs text-muted">Enrolled Candidate</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-border/60 flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-extrabold text-foreground">
                    {s.submissions_count} {s.submissions_count === 1 ? "paper" : "papers"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAnalyzeStudent(s)}
                    className="px-3.5 py-1.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                    <span>Analyze</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Student Analysis Modal */}
      {analyzeStudent && (
        <StudentAnalysisModal
          isOpen={!!analyzeStudent}
          onClose={() => setAnalyzeStudent(null)}
          studentId={analyzeStudent.id}
          studentName={analyzeStudent.name}
          candidateNumber={analyzeStudent.candidate_number}
          cohortId={analyzeStudent.cohort_id || activeCohortId}
          cohortName={analyzeStudent.cohort_name || activeCohort?.name}
        />
      )}

      {/* Batch Import Modal */}
      <BatchAddStudentsModal
        isOpen={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        onImportSuccess={() => {
          fetchStudents();
        }}
      />

    </div>
  );
}
