"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";

interface StudentSuggestion {
  id: string;
  full_name: string;
  email?: string | null;
  candidate_number?: string | null;
  class_name?: string | null;
}

const RELATIONSHIP_OPTIONS: DropdownOption[] = [
  { value: "parent", label: "Parent" },
  { value: "mother", label: "Mother" },
  { value: "father", label: "Father" },
  { value: "guardian", label: "Guardian" },
];

interface LinkedChild {
  id: string;
  student_id: string;
  relationship: string;
  status: "pending" | "active" | "declined" | string;
  linked_at: string;
  student_name: string;
  student_email?: string | null;
  candidate_number?: string | null;
  class_name?: string | null;
}

interface ChildOverview {
  student: {
    id: string;
    full_name: string;
    email?: string | null;
    candidate_number?: string | null;
    class_name?: string | null;
  };
  cohorts: Array<{
    cohort_id: string;
    cohort_name: string;
    subject_code: string;
    session_term: string;
  }>;
  stats: {
    graded_count: number;
    avg_score: number;
    best_score: number;
    attendance_rate: number;
  };
  attendance: {
    total_sessions: number;
    present_count: number;
    late_count: number;
    absent_count: number;
    attendance_rate: number;
  };
  recent_reports: Array<{
    id: string;
    total_marks_awarded: number;
    total_marks_available: number;
    teacher_score_override: number | null;
    teacher_feedback: string | null;
    percentage: string;
    grade: string;
    submission_status: string;
    created_at: string;
    assignment_title: string;
    assignment_type: string;
    subject_code: string;
  }>;
  upcoming_tasks: Array<{
    id: string;
    title: string;
    type: string;
    subject_code: string;
    deadline: string;
    is_online: boolean;
  }>;
}

export function ParentDashboardView() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [links, setLinks] = useState<LinkedChild[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [overview, setOverview] = useState<ChildOverview | null>(null);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);

  // Request Form + Autocomplete
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [selectedCandidate, setSelectedCandidate] = useState<StudentSuggestion | null>(null);
  const [suggestions, setSuggestions] = useState<StudentSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [relationship, setRelationship] = useState("parent");
  const [isSending, setIsSending] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    const q = identifier.trim();
    if (!q || (selectedCandidate && selectedCandidate.full_name === q)) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        if (!token) return;
        const res = await fetch(`/api/parents/links?q=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setSuggestions(Array.isArray(data.students) ? data.students : []);
        }
      } catch {
        // ignore
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [identifier, selectedCandidate]);

  const loadLinks = useCallback(async () => {
    try {
      setIsLoadingLinks(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      if (!token) return;

      const res = await fetch("/api/parents/links", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const rows: LinkedChild[] = Array.isArray(data.links) ? data.links : [];
        setLinks(rows);
        const firstActive = rows.find((r) => r.status === "active");
        if (firstActive) {
          setSelectedStudentId((prev) => prev || firstActive.student_id);
        } else {
          setShowRequestForm(true);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingLinks(false);
    }
  }, []);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const loadOverview = useCallback(async (studentId: string) => {
    try {
      setIsLoadingOverview(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      if (!token) return;

      const res = await fetch(`/api/parents/overview?student_id=${encodeURIComponent(studentId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentId) {
      loadOverview(selectedStudentId);
    }
  }, [selectedStudentId, loadOverview]);

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      toast.error("Missing Student Info", "Enter your child's email, phone number, or candidate #.");
      return;
    }

    setIsSending(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/parents/links", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          student_id: selectedCandidate?.id || undefined,
          identifier: identifier.trim(),
          relationship,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send request.");

      toast.success(
        "Request Sent",
        `Waiting for ${data.link?.student_name || "your child"} to accept on their dashboard.`
      );
      setIdentifier("");
      setSelectedCandidate(null);
      setSuggestions([]);
      await loadLinks();
    } catch (err: unknown) {
      toast.error("Request Failed", err instanceof Error ? err.message : "Could not send request.");
    } finally {
      setIsSending(false);
    }
  };

  const activeChildren = links.filter((l) => l.status === "active");
  const pendingOrDeclined = links.filter((l) => l.status !== "active");

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
              Parent Portal
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Welcome, {user?.full_name || "Parent"}
          </h1>
          <p className="text-xs text-muted mt-1">
            Monitor your child&apos;s graded papers, attendance, and upcoming deadlines.
          </p>
        </div>

        {activeChildren.length > 0 && (
          <button
            type="button"
            onClick={() => setShowRequestForm((v) => !v)}
            className="px-4 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-sm transition-all cursor-pointer self-start md:self-center"
          >
            {showRequestForm ? "Hide Link Form" : "+ Link Another Child"}
          </button>
        )}
      </div>

      {/* Parenting Request Form */}
      {(showRequestForm || activeChildren.length === 0) && (
        <div className="p-6 rounded-3xl bg-surface border border-border shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              Send Parenting Request to Your Child
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Enter your child&apos;s student email, phone number, or candidate number. They will receive a request on their dashboard to accept.
            </p>
          </div>

          <form onSubmit={handleSendRequest} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
            <div className="md:col-span-6 relative" ref={searchBoxRef}>
              <input
                type="text"
                required
                value={identifier}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setSelectedCandidate(null);
                  setShowSuggestions(true);
                }}
                placeholder="Search child's name, email, phone, or candidate #..."
                autoComplete="off"
                className={`w-full px-4 py-3 rounded-2xl bg-background border text-xs text-foreground placeholder:text-muted/60 focus:outline-none transition-all ${
                  selectedCandidate
                    ? "border-emerald-500/50 focus:border-emerald-500"
                    : "border-border focus:border-secondary"
                }`}
              />

              {selectedCandidate && (
                <span className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 text-[10px] font-bold border border-emerald-500/20">
                  Selected: {selectedCandidate.full_name}
                  {selectedCandidate.candidate_number ? ` (#${selectedCandidate.candidate_number})` : ""}
                </span>
              )}

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border rounded-2xl shadow-xl py-1 max-h-60 overflow-y-auto no-scrollbar">
                  <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted border-b border-border/60">
                    Matching Students
                  </div>
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedCandidate(s);
                        setIdentifier(s.full_name);
                        setShowSuggestions(false);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-secondary-light/60 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-secondary text-white font-black text-[10px] flex items-center justify-center shrink-0">
                          {s.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{s.full_name}</p>
                          <p className="text-[10px] text-muted truncate">
                            {s.class_name || "Student"}
                            {s.email ? ` · ${s.email}` : ""}
                          </p>
                        </div>
                      </div>
                      {s.candidate_number && (
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-background border border-border text-primary shrink-0">
                          #{s.candidate_number}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="md:col-span-3">
              <RoundedDropdown
                options={RELATIONSHIP_OPTIONS}
                value={relationship}
                onChange={setRelationship}
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={isSending}
                className="w-full py-3 px-5 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                {isSending ? "Sending..." : "Send Request →"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pending / Declined Requests */}
      {pendingOrDeclined.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
            Parenting Requests ({pendingOrDeclined.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingOrDeclined.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-surface border border-border flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-extrabold text-foreground">{req.student_name}</p>
                  <p className="text-[11px] text-muted">
                    {req.class_name || "Student"}
                    {req.candidate_number ? ` · #${req.candidate_number}` : ""}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                    req.status === "pending"
                      ? "bg-amber-500/15 text-amber-700"
                      : "bg-rose-500/15 text-rose-700"
                  }`}
                >
                  {req.status === "pending" ? "Waiting Approval" : "Declined"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Linked Child Overview */}
      {isLoadingLinks ? (
        <div className="py-16 flex justify-center">
          <CatLoader size="lg" text="Loading linked students..." />
        </div>
      ) : activeChildren.length > 0 ? (
        <div className="space-y-6">
          {/* Child Switcher Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            {activeChildren.map((child) => {
              const active = selectedStudentId === child.student_id;
              return (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => setSelectedStudentId(child.student_id)}
                  className={`px-4 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? "bg-secondary text-white border-secondary shadow-xs"
                      : "bg-surface text-foreground border-border hover:bg-background"
                  }`}
                >
                  {child.student_name}
                  {child.candidate_number ? ` (#${child.candidate_number})` : ""}
                </button>
              );
            })}
          </div>

          {isLoadingOverview || !overview ? (
            <div className="py-16 flex justify-center">
              <CatLoader size="lg" text="Loading student progress..." />
            </div>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted block">
                    Average Score
                  </span>
                  <span className="text-2xl font-black text-primary mt-1 block">
                    {overview.stats.avg_score}%
                  </span>
                </div>
                <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted block">
                    Highest Score
                  </span>
                  <span className="text-2xl font-black text-emerald-600 mt-1 block">
                    {overview.stats.best_score}%
                  </span>
                </div>
                <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted block">
                    Attendance Rate
                  </span>
                  <span className="text-2xl font-black text-foreground mt-1 block">
                    {overview.attendance.attendance_rate}%
                  </span>
                  <span className="text-[11px] text-muted">
                    {overview.attendance.present_count}P · {overview.attendance.late_count}L ·{" "}
                    {overview.attendance.absent_count}A
                  </span>
                </div>
                <div className="p-5 rounded-3xl bg-surface border border-border shadow-xs">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted block">
                    Graded Papers
                  </span>
                  <span className="text-2xl font-black text-foreground mt-1 block">
                    {overview.stats.graded_count}
                  </span>
                </div>
              </div>

              {/* Recent Reports + Upcoming Tasks */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 p-6 rounded-3xl bg-surface border border-border shadow-xs space-y-4">
                  <h3 className="text-sm font-extrabold text-foreground">
                    Recent Graded Reports
                  </h3>
                  {overview.recent_reports.length === 0 ? (
                    <p className="text-xs text-muted py-6 text-center">
                      No graded papers yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {overview.recent_reports.map((rep) => {
                        const awarded =
                          rep.teacher_score_override !== null &&
                          rep.teacher_score_override !== undefined
                            ? rep.teacher_score_override
                            : rep.total_marks_awarded;
                        return (
                          <div
                            key={rep.id}
                            className="p-4 rounded-2xl bg-background border border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-xs font-extrabold text-foreground">
                                {rep.assignment_title}
                              </p>
                              <p className="text-[11px] text-muted mt-0.5">
                                {rep.subject_code} ·{" "}
                                {new Date(rep.created_at).toLocaleDateString()}
                              </p>
                              {rep.teacher_feedback && (
                                <p className="text-[11px] text-foreground/80 mt-1.5 italic">
                                  &ldquo;{rep.teacher_feedback}&rdquo;
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-xs font-extrabold text-foreground">
                                {awarded}/{rep.total_marks_available} ({rep.percentage})
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-secondary text-white text-[11px] font-extrabold">
                                {rep.grade}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 p-6 rounded-3xl bg-surface border border-border shadow-xs space-y-4">
                  <h3 className="text-sm font-extrabold text-foreground">
                    Upcoming Exams &amp; Deadlines
                  </h3>
                  {overview.upcoming_tasks.length === 0 ? (
                    <p className="text-xs text-muted py-6 text-center">
                      No upcoming deadlines.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overview.upcoming_tasks.map((t) => (
                        <div
                          key={t.id}
                          className="p-3.5 rounded-2xl bg-background border border-border/80 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-foreground truncate">
                              {t.title}
                            </p>
                            <p className="text-[11px] text-muted">
                              {t.subject_code} · {t.is_online ? "Online" : "In-Person"}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono font-bold text-primary shrink-0">
                            {new Date(t.deadline).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
