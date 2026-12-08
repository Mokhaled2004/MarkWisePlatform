"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "@/lib/context/NotificationContext";
import { RoundedDropdown, DropdownOption } from "@/components/ui/RoundedDropdown";

interface StudentOption {
  id: string;
  name: string;
  email?: string | null;
  candidate_number?: string | null;
  school_id?: string | null;
  school_name?: string | null;
  cohort_id?: string | null;
  cohort_name?: string | null;
}

interface OfflineScanUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  assignment: {
    id: string;
    access_code: string;
    title: string;
    cohort_id: string;
    cohort_name?: string;
    subject_code: string;
  } | null;
}

export function OfflineScanUploadModal({
  isOpen,
  onClose,
  onSuccess,
  assignment,
}: OfflineScanUploadModalProps) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [schoolFilter, setSchoolFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentOption | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadedSession, setUploadedSession] = useState<
    { name: string; file: string; time: string }[]
  >([]);

  useEffect(() => {
    if (!isOpen || !assignment) return;
    setSelectedStudent(null);
    setSelectedFile(null);
    setIsDragOver(false);
    setSearchQuery("");
    setSchoolFilter("ALL");
    setUploadedSession([]);

    const loadStudents = async () => {
      setLoadingStudents(true);
      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        const url = assignment.cohort_id
          ? `/api/students?cohort_id=${encodeURIComponent(assignment.cohort_id)}`
          : "/api/students";
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        const list: StudentOption[] = Array.isArray(data.students) ? data.students : [];
        setStudents(list);
      } catch {
        setStudents([]);
      } finally {
        setLoadingStudents(false);
      }
    };
    loadStudents();
  }, [isOpen, assignment]);

  const schoolOptions: DropdownOption[] = useMemo(() => {
    const names = new Set<string>();
    students.forEach((s) => {
      if (s.school_name?.trim()) names.add(s.school_name.trim());
    });
    const sorted = Array.from(names).sort((a, b) => a.localeCompare(b));
    return [
      { value: "ALL", label: `All Schools (${students.length} students)` },
      ...sorted.map((sch) => ({ value: sch, label: sch })),
    ];
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (schoolFilter !== "ALL") {
        if ((s.school_name || "").trim() !== schoolFilter) return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.candidate_number || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q) ||
        (s.school_name || "").toLowerCase().includes(q)
      );
    });
  }, [students, schoolFilter, searchQuery]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setSelectedFile(f);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignment || !selectedFile) return;
    const targetName = selectedStudent?.name || searchQuery.trim();
    if (!targetName) {
      toast.error("Student Required", "Please select a student from the list.");
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("assignment_id", assignment.id);
      form.append("access_code", assignment.access_code);
      if (selectedStudent?.id) form.append("student_id", selectedStudent.id);
      form.append("student_name", targetName);
      if (selectedStudent?.candidate_number) {
        form.append("candidate_number", selectedStudent.candidate_number);
      }
      form.append("file", selectedFile);

      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/assignments/offline-upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      toast.success("Offline Scan Uploaded", `${targetName}'s paper is queued for grading.`);
      setUploadedSession((prev) => [
        {
          name: targetName,
          file: selectedFile.name,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
        ...prev,
      ]);
      setSelectedStudent(null);
      setSearchQuery("");
      setSelectedFile(null);
      if (fileRef.current) fileRef.current.value = "";
      onSuccess();
    } catch (err: unknown) {
      toast.error("Upload Failed", err instanceof Error ? err.message : "Could not upload scan.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && assignment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-4xl w-full max-w-2xl border border-border shadow-2xl overflow-visible"
          >
            <div className="px-7 py-5 bg-[#26192e] text-white rounded-t-4xl flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  Offline Paper Scan Uploader
                </p>
                <h2 className="text-lg font-extrabold">{assignment.title}</h2>
                <p className="text-xs text-white/75">
                  {assignment.subject_code} · {assignment.access_code}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpload} className="p-7 space-y-5">
              {/* Filter by School (Custom RoundedDropdown) */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">
                  Filter by School
                </label>
                <RoundedDropdown
                  options={schoolOptions}
                  value={schoolFilter}
                  onChange={(val) => {
                    setSchoolFilter(val);
                    setSelectedStudent(null);
                  }}
                  placeholder="All Schools"
                />
              </div>

              {/* Searchable Student Autocomplete */}
              <div className="relative">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">
                  Select Student (Search / Autocomplete)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={
                      selectedStudent
                        ? `${selectedStudent.name}${selectedStudent.candidate_number ? ` (#${selectedStudent.candidate_number})` : ""}`
                        : searchQuery
                    }
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setSelectedStudent(null);
                      setSearchQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    placeholder={
                      loadingStudents
                        ? "Loading students..."
                        : "Type student name, candidate #, or email..."
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-surface-hover border border-border text-sm font-medium outline-none focus:border-primary pr-9"
                  />
                  {(selectedStudent || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudent(null);
                        setSearchQuery("");
                        setDropdownOpen(true);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {dropdownOpen && !selectedStudent && (
                  <div className="absolute z-30 mt-1.5 w-full max-h-56 overflow-y-auto rounded-2xl bg-white border border-border shadow-xl divide-y divide-border/50">
                    {filteredStudents.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-muted">
                        No matching students found.
                      </div>
                    ) : (
                      filteredStudents.slice(0, 30).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setSelectedStudent(st);
                            setSearchQuery(st.name);
                            setDropdownOpen(false);
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-surface-hover flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <p className="text-xs font-bold text-foreground">{st.name}</p>
                            <p className="text-[10px] text-muted">
                              {st.candidate_number ? `#${st.candidate_number}` : "No Cand #"}
                              {st.school_name ? ` · ${st.school_name}` : ""}
                            </p>
                          </div>
                          {st.cohort_name && (
                            <span className="px-2 py-0.5 rounded-full bg-surface-hover border border-border text-[10px] font-semibold text-muted shrink-0">
                              {st.cohort_name}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Custom Drag & Drop Zone */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">
                  Scanned Answer Paper (PDF / Image)
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setSelectedFile(f);
                  }}
                />

                {selectedFile ? (
                  <div className="p-4 rounded-3xl border-2 border-emerald-500/40 bg-emerald-50/25 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-secondary text-white flex items-center justify-center shrink-0 shadow-xs">
                        <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-extrabold text-foreground truncate max-w-[280px]">
                            {selectedFile.name}
                          </p>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                            Ready
                          </span>
                        </div>
                        <p className="text-[11px] text-muted mt-0.5">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB &bull; {selectedFile.type || "Document"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-full bg-surface border border-border hover:bg-surface-hover text-[11px] font-bold text-foreground cursor-pointer"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(null);
                          if (fileRef.current) fileRef.current.value = "";
                        }}
                        className="w-8 h-8 rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive flex items-center justify-center cursor-pointer"
                        title="Remove file"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDrop={handleDrop}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onClick={() => fileRef.current?.click()}
                    className={`p-7 rounded-3xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center text-center ${
                      isDragOver
                        ? "border-secondary bg-secondary-light/60 scale-[1.01]"
                        : "border-border hover:border-secondary/40 bg-background/50 hover:bg-background"
                    }`}
                  >
                    <div className="w-12 h-12 rounded-full bg-secondary-light flex items-center justify-center text-secondary mb-2.5 shadow-2xs">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                    </div>
                    <p className="text-xs font-bold text-foreground">
                      Drag and drop the student&apos;s scanned PDF or image here
                    </p>
                    <p className="text-[11px] text-muted mt-1">
                      Accepts PDF, JPG, PNG or WEBP
                    </p>
                    <span className="mt-3 px-4 py-1.5 rounded-full bg-surface border border-border text-[11px] font-bold text-secondary shadow-xs">
                      Browse from Computer
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-full border border-border text-xs font-bold text-foreground hover:bg-surface-hover cursor-pointer"
                >
                  Done
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile || (!selectedStudent && !searchQuery.trim())}
                  className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {uploading ? "Uploading..." : "Upload Offline Scan"}
                </button>
              </div>

              {uploadedSession.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                    Uploaded in this session ({uploadedSession.length})
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {uploadedSession.map((u, idx) => (
                      <div key={idx} className="text-[11px] text-emerald-950 flex justify-between">
                        <span className="font-semibold">{u.name}</span>
                        <span className="text-emerald-700">{u.file} · {u.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
