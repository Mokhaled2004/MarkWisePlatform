"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { CustomDatePicker } from "@/components/ui/CustomDatePicker";
import { StudentAttendanceView } from "@/components/attendance/StudentAttendanceView";

interface StudentRow {
  id: string;
  name: string;
  candidate_number?: string | null;
  cohort_name?: string | null;
}

type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT";

interface RecentDateSummary {
  attendance_date: string;
  total: number;
  present_count: number;
}

function getTodayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export default function AttendancePage() {
  const { isTeacher, role } = useAuth();
  const { activeCohort, activeCohortId } = useCohort();
  const { toast } = useToast();
  const isStudent = !isTeacher && role === "student";
  const isParent = !isTeacher && role === "parent";

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [recentDates, setRecentDates] = useState<RecentDateSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setSelectedDate((prev) => prev || getTodayStr());
  }, []);

  const fetchAttendanceData = useCallback(async () => {
    if (!selectedDate) return;
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const stuParams = new URLSearchParams();
      if (activeCohortId) stuParams.set("cohort_id", activeCohortId);

      const attParams = new URLSearchParams();
      attParams.set("date", selectedDate);
      if (activeCohortId) attParams.set("cohort_id", activeCohortId);

      const [stuRes, attRes] = await Promise.all([
        fetch(`/api/students?${stuParams.toString()}`, { headers }),
        fetch(`/api/attendance?${attParams.toString()}`, { headers }),
      ]);

      let stuList: StudentRow[] = [];
      if (stuRes.ok) {
        const sData = await stuRes.json();
        stuList = Array.isArray(sData.students) ? sData.students : [];
        setStudents(stuList);
      }

      const nextMap: Record<string, AttendanceStatus> = {};
      for (const s of stuList) {
        nextMap[s.id] = "PRESENT";
      }

      if (attRes.ok) {
        const aData = await attRes.json();
        const recs: Array<{ student_key: string; status: string }> = Array.isArray(aData.records)
          ? aData.records
          : [];
        for (const r of recs) {
          const st = r.status.toUpperCase();
          if (st === "PRESENT" || st === "LATE" || st === "ABSENT") {
            nextMap[r.student_key] = st;
          }
        }
        setRecentDates(Array.isArray(aData.recent_dates) ? aData.recent_dates : []);
      }

      setStatusMap(nextMap);
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  }, [activeCohortId, selectedDate]);

  useEffect(() => {
    fetchAttendanceData();
  }, [fetchAttendanceData]);

  const setStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setStatusMap((prev) => ({ ...prev, [studentId]: status }));
  };

  const markAllPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of students) next[s.id] = "PRESENT";
    setStatusMap(next);
  };

  const handleSaveAttendance = async () => {
    if (students.length === 0) return;
    try {
      setIsSaving(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const entries = students.map((s) => ({
        student_key: s.id,
        student_name: s.name,
        status: statusMap[s.id] || "PRESENT",
      }));

      const res = await fetch("/api/attendance", {
        method: "POST",
        headers,
        body: JSON.stringify({
          date: selectedDate,
          cohort_id: activeCohortId,
          entries,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save attendance");

      toast.success("Attendance Saved", `Recorded ${entries.length} students for ${selectedDate}.`);
      fetchAttendanceData();
    } catch (err: unknown) {
      toast.error(
        "Save Failed",
        err instanceof Error ? err.message : "Could not save attendance."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.candidate_number || "").toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const counts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const s of students) {
      const st = statusMap[s.id] || "PRESENT";
      if (st === "PRESENT") present++;
      else if (st === "LATE") late++;
      else absent++;
    }
    return { present, late, absent };
  }, [students, statusMap]);

  if (isStudent || isParent) {
    return <StudentAttendanceView isParent={isParent} />;
  }

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 mb-1 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-success" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-success">
              Daily Roll Call
            </span>
            {activeCohort && (
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-light text-secondary text-[10px] font-extrabold">
                {activeCohort.name}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Attendance
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Pick a date, tick student attendance (Present, Late, or Absent), and save directly to your cohort record.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <div className="w-48">
            <CustomDatePicker value={selectedDate} onChange={setSelectedDate} />
          </div>

          <button
            type="button"
            onClick={markAllPresent}
            disabled={students.length === 0}
            className="h-10 px-4 rounded-full bg-surface border border-border hover:border-secondary text-xs font-bold text-foreground transition-colors cursor-pointer disabled:opacity-50"
          >
            Mark All Present
          </button>

          <button
            type="button"
            onClick={handleSaveAttendance}
            disabled={isSaving || students.length === 0}
            className="h-10 px-5 rounded-full bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save Attendance"}
          </button>
        </div>
      </div>

      {/* Summary Pills + Search + Recent Dates */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1.5 rounded-full bg-[#ecfdf5] text-success border border-[#a7f3d0] text-xs font-extrabold">
            {counts.present} Present
          </span>
          <span className="px-3 py-1.5 rounded-full bg-primary-light text-primary border border-primary/25 text-xs font-extrabold">
            {counts.late} Late
          </span>
          <span className="px-3 py-1.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20 text-xs font-extrabold">
            {counts.absent} Absent
          </span>

          {recentDates.length > 0 && (
            <div className="hidden xl:flex items-center gap-1.5 ml-2 pl-3 border-l border-border">
              <span className="text-[10px] font-bold uppercase text-muted">Recent:</span>
              {recentDates.slice(0, 4).map((rd) => (
                <button
                  key={rd.attendance_date}
                  type="button"
                  onClick={() => setSelectedDate(rd.attendance_date)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    selectedDate === rd.attendance_date
                      ? "bg-secondary text-white border-secondary"
                      : "bg-surface text-muted border-border hover:text-foreground"
                  }`}
                >
                  {rd.attendance_date} ({rd.present_count}/{rd.total})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            placeholder="Search student or #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-full bg-surface border border-border text-xs text-foreground placeholder:text-muted/60 focus:border-secondary outline-hidden shadow-2xs"
          />
        </div>
      </div>

      {/* Students Checklist */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <CatLoader size="lg" text="Loading student roster..." />
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-surface rounded-3xl border border-dashed border-border/80">
          <h3 className="text-base font-extrabold text-foreground">No Students Found</h3>
          <p className="text-xs text-muted max-w-sm mt-1">
            Add students to your cohort first to take daily attendance.
          </p>
        </div>
      ) : (
        <div className="bg-surface rounded-3xl border border-border/90 divide-y divide-border/60 overflow-hidden shadow-xs">
          {filteredStudents.map((stu) => {
            const current = statusMap[stu.id] || "PRESENT";
            const initial = stu.name.trim().charAt(0).toUpperCase() || "S";

            return (
              <div
                key={stu.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-background/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-secondary-light border border-secondary/15 text-secondary font-extrabold text-xs flex items-center justify-center shrink-0">
                    {initial}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-foreground truncate">
                        {stu.name}
                      </span>
                      {stu.candidate_number && (
                        <span className="text-[11px] font-mono text-muted">
                          #{stu.candidate_number}
                        </span>
                      )}
                    </div>
                    {stu.cohort_name && (
                      <span className="text-[11px] text-muted">{stu.cohort_name}</span>
                    )}
                  </div>
                </div>

                {/* Tick / Toggle Buttons */}
                <div className="inline-flex items-center gap-1.5 p-1 rounded-full bg-background border border-border self-start sm:self-auto shrink-0">
                  {(
                    [
                      { id: "PRESENT", label: "✓ Present", activeCls: "bg-success text-white shadow-2xs" },
                      { id: "LATE", label: "Late", activeCls: "bg-primary text-white shadow-2xs" },
                      { id: "ABSENT", label: "✕ Absent", activeCls: "bg-destructive text-white shadow-2xs" },
                    ] as const
                  ).map((opt) => {
                    const isActive = current === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStudentStatus(stu.id, opt.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          isActive ? opt.activeCls : "text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
