"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import * as XLSX from "xlsx";
import { useCohort } from "@/lib/context/CohortContext";
import { useToast } from "@/lib/context/NotificationContext";

interface ParsedStudent {
  name: string;
  candidate_number: string;
  email: string;
}

interface BatchAddStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: () => void;
}

export function BatchAddStudentsModal({
  isOpen,
  onClose,
  onImportSuccess,
}: BatchAddStudentsModalProps) {
  const { cohorts, activeCohort, activeCohortId } = useCohort();
  const { toast } = useToast();

  const [selectedCohortId, setSelectedCohortId] = useState<string>(
    activeCohortId || (cohorts.length > 0 ? cohorts[0].id : "")
  );

  useEffect(() => {
    if (activeCohortId) {
      setSelectedCohortId(activeCohortId);
    }
  }, [activeCohortId, isOpen]);

  const [inputMode, setInputMode] = useState<"paste" | "upload">("paste");
  const [pasteText, setPasteText] = useState("");
  const [parsedStudents, setParsedStudents] = useState<ParsedStudent[]>([]);
  const [defaultPassword, setDefaultPassword] = useState("changeme123");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedResults, setImportedResults] = useState<{
    cohort_name: string;
    imported_count: number;
    students: Array<{
      name: string;
      candidate_number?: string | null;
      email: string;
      password: string;
    }>;
  } | null>(null);

  const [copiedSlip, setCopiedSlip] = useState(false);
  const [cohortDropdownOpen, setCohortDropdownOpen] = useState(false);
  const cohortDropdownRef = useRef<HTMLDivElement>(null);

  const handleClose = () => {
    setImportedResults(null);
    setPasteText("");
    setParsedStudents([]);
    setError(null);
    setCopiedSlip(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      setImportedResults(null);
      setPasteText("");
      setParsedStudents([]);
      setError(null);
      setCopiedSlip(false);
    }
  }, [isOpen]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (cohortDropdownRef.current && !cohortDropdownRef.current.contains(event.target as Node)) {
        setCohortDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedCohort = cohorts.find((c) => c.id === selectedCohortId) || cohorts[0] || null;

  if (!isOpen) return null;

  // Handle Text Paste Parsing (Supports CSV, TSV, and "Name, ID" format)
  const handleParsePasteText = (text: string) => {
    setPasteText(text);
    setError(null);
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const list: ParsedStudent[] = [];

    for (const line of lines) {
      // Split by tab, comma, or semicolon
      const parts = line.includes("\t")
        ? line.split("\t")
        : line.includes(",")
        ? line.split(",")
        : line.includes(";")
        ? line.split(";")
        : [line];

      const cleanParts = parts.map((p) => p.trim());
      const name = cleanParts[0] || "";

      // Skip header lines like "Name, Candidate ID"
      if (name.toLowerCase() === "name" || name.toLowerCase() === "student name") {
        continue;
      }

      if (name) {
        list.push({
          name,
          candidate_number: cleanParts[1] || "",
          email: cleanParts[2] && cleanParts[2].includes("@") ? cleanParts[2] : "",
        });
      }
    }

    setParsedStudents(list);
  };

  // Handle Excel / CSV File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary" });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });

        const list: ParsedStudent[] = [];

        for (let i = 0; i < data.length; i++) {
          const row = data[i] || [];
          if (!row || row.length === 0) continue;

          const col0 = String(row[0] || "").trim();
          const col1 = String(row[1] || "").trim();
          const col2 = String(row[2] || "").trim();

          // Skip headers
          if (
            i === 0 &&
            (col0.toLowerCase().includes("name") ||
              col0.toLowerCase().includes("student"))
          ) {
            continue;
          }

          if (col0) {
            list.push({
              name: col0,
              candidate_number: col1 || "",
              email: col2.includes("@") ? col2 : "",
            });
          }
        }

        setParsedStudents(list);
      } catch (err: unknown) {
        setError("Failed to parse Excel file. Please ensure it is a valid .xlsx or .csv");
      }
    };

    reader.readAsBinaryString(file);
  };

  // Submit Batch Import to API
  const handleImportSubmit = async () => {
    if (!selectedCohortId) {
      setError("Please select a target cohort");
      return;
    }

    if (parsedStudents.length === 0) {
      setError("Please add at least one student to import");
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      const res = await fetch("/api/students/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cohort_id: selectedCohortId,
          students: parsedStudents,
          default_password: defaultPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to batch import students");
      }

      setImportedResults(data);
      toast.success(
        "Roster Provisioned",
        `Successfully enrolled ${data.imported_count} students into ${data.cohort_name}`,
        { persist: true }
      );
      onImportSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error importing students");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopySlip = () => {
    if (!importedResults) return;
    const lines = [
      `=== MarkWise Student Credential Slip ===`,
      `Cohort: ${importedResults.cohort_name}`,
      `Default Password: ${defaultPassword}`,
      `----------------------------------------`,
      ...importedResults.students.map(
        (s) =>
          `Student: ${s.name} | Candidate #: ${s.candidate_number || "N/A"} | Login: ${s.email}`
      ),
    ];

    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedSlip(true);
    setTimeout(() => setCopiedSlip(false), 2200);
  };

  const handleDownloadCsv = () => {
    if (!importedResults) return;
    const rows = [
      ["Student Name", "Candidate Number", "Login Email", "Temporary Password"],
      ...importedResults.students.map((s) => [
        s.name,
        s.candidate_number || "",
        s.email,
        s.password,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students Roster");
    XLSX.writeFile(wb, `${importedResults.cohort_name}_students_credentials.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-surface border border-border rounded-4xl p-6 sm:p-8 shadow-2xl space-y-6 max-h-[92vh] overflow-y-auto no-scrollbar">
        
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border/80 pb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-secondary text-white">
                Roster Provisioning
              </span>
            </div>
            <h2 className="text-xl font-black text-foreground tracking-tight">
              Batch Add Students &amp; Auto-Create Accounts
            </h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Import your class roster from Excel, CSV, or paste names. Student accounts and Candidate IDs will be generated automatically.
            </p>
          </div>

          <button
            onClick={handleClose}
            className="p-2 rounded-2xl hover:bg-surface-hover text-muted hover:text-foreground transition-all cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Error notification */}
        {error && (
          <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold">
            {error}
          </div>
        )}

        {/* SUCCESS VIEW */}
        {importedResults ? (
          <div className="space-y-6 py-2">
            <div className="p-6 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto mb-2">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-base font-extrabold text-foreground">
                Successfully Enrolled {importedResults.imported_count} Students!
              </h3>
              <p className="text-xs text-muted max-w-md mx-auto">
                Accounts are active in <strong>{importedResults.cohort_name}</strong>. Students can now submit homework with one-click autocomplete or sign in directly.
              </p>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySlip}
                  className="px-4 py-2 rounded-xl bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                  </svg>
                  <span>{copiedSlip ? "Copied Credential Slip!" : "Copy Credential Slip"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="px-4 py-2 rounded-xl bg-surface-hover hover:bg-border border border-border text-foreground text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Download Excel (.xlsx)</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-border text-foreground text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* FORM VIEW */
          <div className="space-y-5">
            
            {/* Cohort & Subject Display (Inherited directly from Active Scope) */}
            {activeCohort ? (
              <div className="p-4 rounded-3xl bg-secondary-light/60 border border-secondary/15 flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-secondary text-white flex items-center justify-center shrink-0 shadow-xs font-black text-sm">
                    {activeCohort.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-foreground">
                        {activeCohort.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-secondary text-white text-[10px] font-bold">
                        {activeCohort.subject_code}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted mt-0.5">
                      Class Join Code: <strong className="font-mono text-foreground">{activeCohort.class_code}</strong>
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 shrink-0">
                  Active Scope
                </span>
              </div>
            ) : (
              /* Only if no cohort is active, show the custom selector */
              <div className="relative" ref={cohortDropdownRef}>
                <label className="text-xs font-bold text-foreground block mb-1.5">
                  Select Target Cohort <span className="text-destructive">*</span>
                </label>

                {/* Custom Trigger */}
                <button
                  type="button"
                  onClick={() => setCohortDropdownOpen(!cohortDropdownOpen)}
                  className="w-full px-4 py-3 rounded-2xl bg-surface hover:bg-surface-hover/80 border border-border focus:border-secondary focus:ring-2 focus:ring-secondary/15 transition-all flex items-center justify-between text-xs cursor-pointer shadow-2xs"
                >
                  {selectedCohort ? (
                    <div className="flex items-center gap-2.5 truncate">
                      <span className="font-extrabold text-foreground truncate">
                        {selectedCohort.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-secondary-light text-secondary text-[10px] font-bold">
                        {selectedCohort.subject_code}
                      </span>
                      <span className="font-mono text-[10px] text-muted hidden sm:inline">
                        Code: {selectedCohort.class_code}
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted">Select a cohort...</span>
                  )}

                  <svg
                    className={`w-4 h-4 text-muted transition-transform shrink-0 ml-2 ${
                      cohortDropdownOpen ? "rotate-180" : ""
                    }`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Floating Menu Popover */}
                <AnimatePresence>
                  {cohortDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-surface border border-border rounded-2xl shadow-2xl p-1.5 max-h-56 overflow-y-auto no-scrollbar"
                    >
                      <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted border-b border-border/60 mb-1">
                        Available Classes ({cohorts.length})
                      </div>
                      {cohorts.map((c) => {
                        const isSelected = c.id === selectedCohortId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCohortId(c.id);
                              setCohortDropdownOpen(false);
                            }}
                            className={`w-full p-2.5 rounded-xl text-left transition-colors flex items-center justify-between text-xs cursor-pointer ${
                              isSelected
                                ? "bg-secondary text-white font-bold shadow-xs"
                                : "hover:bg-surface-hover text-foreground"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 truncate">
                              <span className="truncate">{c.name}</span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  isSelected
                                    ? "bg-white/20 text-white"
                                    : "bg-secondary-light text-secondary"
                                }`}
                              >
                                {c.subject_code}
                              </span>
                              <span
                                className={`font-mono text-[10px] ${
                                  isSelected ? "text-white/70" : "text-muted"
                                }`}
                              >
                                Code: {c.class_code}
                              </span>
                            </div>

                            {isSelected && (
                              <svg className="w-4 h-4 text-primary shrink-0 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Input Mode Toggle */}
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <button
                type="button"
                onClick={() => setInputMode("paste")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  inputMode === "paste"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Quick Paste (Names &amp; IDs)
              </button>
              <button
                type="button"
                onClick={() => setInputMode("upload")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  inputMode === "upload"
                    ? "bg-secondary text-white shadow-2xs"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
              >
                Upload Excel / CSV
              </button>
            </div>

            {/* Mode 1: Quick Paste */}
            {inputMode === "paste" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Paste student names (one per line, format: <code>Name, Candidate #</code>)</span>
                  <span className="font-mono text-[11px] text-primary">e.g. Mohamed Bayoumy, 0109</span>
                </div>
                <textarea
                  rows={5}
                  value={pasteText}
                  onChange={(e) => handleParsePasteText(e.target.value)}
                  placeholder="Mohamed Bayoumy, 0109&#10;Sarah Jenkins, 0110&#10;Omar Farooq, 0111"
                  className="w-full p-4 rounded-2xl bg-surface border border-border text-xs font-mono text-foreground placeholder:text-muted/60 focus:border-secondary focus:ring-1 focus:ring-secondary/20 outline-hidden transition-all"
                />
              </div>
            ) : (
              /* Mode 2: File Upload */
              <div className="space-y-3">
                <label className="border-2 border-dashed border-border hover:border-secondary/50 rounded-3xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all bg-surface-hover/30 hover:bg-surface-hover/60">
                  <div className="w-12 h-12 rounded-2xl bg-secondary-light text-secondary flex items-center justify-center mb-3">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                  </div>
                  <span className="text-xs font-bold text-foreground mb-1">
                    Click to select .xlsx, .xls, or .csv roster
                  </span>
                  <span className="text-[11px] text-muted">
                    Columns: Column A = Full Name, Column B = Candidate ID (Optional)
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {/* Parsed Preview Table */}
            {parsedStudents.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">
                    Parsed Students ({parsedStudents.length})
                  </span>
                  <span className="text-[11px] text-emerald-600 font-bold">
                    Ready for import
                  </span>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-2xl border border-border bg-surface text-xs no-scrollbar">
                  <table className="w-full text-left">
                    <thead className="bg-surface-hover border-b border-border text-[10px] uppercase font-bold text-muted sticky top-0">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Student Name</th>
                        <th className="py-2 px-3">Candidate #</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {parsedStudents.map((s, idx) => (
                        <tr key={idx} className="hover:bg-surface-hover/50">
                          <td className="py-2 px-3 text-muted">{idx + 1}</td>
                          <td className="py-2 px-3 font-bold text-foreground">{s.name}</td>
                          <td className="py-2 px-3 font-mono text-muted">
                            {s.candidate_number || "Auto-assign"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Default Password Setting */}
            <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-hover border border-border/80 text-xs">
              <div>
                <span className="font-bold text-foreground block">Default Temporary Password</span>
                <span className="text-[11px] text-muted">Students can sign in with this password and change it.</span>
              </div>
              <input
                type="text"
                value={defaultPassword}
                onChange={(e) => setDefaultPassword(e.target.value)}
                className="w-32 px-3 py-1.5 rounded-xl bg-surface border border-border text-xs font-mono text-foreground text-center"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-full hover:bg-surface-hover border border-border text-xs font-bold text-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoading || parsedStudents.length === 0}
                onClick={handleImportSubmit}
                className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer active:scale-95"
              >
                {isLoading ? (
                  <span>Importing Roster...</span>
                ) : (
                  <>
                    <span>Import {parsedStudents.length} Students</span>
                    <span className="text-primary font-black">&rarr;</span>
                  </>
                )}
              </button>
            </div>

          </div>
        )}

      </div>
    </div>
  );
}
