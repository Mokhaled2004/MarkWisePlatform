"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";
import { useToast } from "@/lib/context/NotificationContext";
import { useAuth } from "@/lib/context/AuthContext";
import type { ResourceItem } from "@/components/assignments/ResourceAttachmentsEditor";

interface AssignmentData {
  id: string;
  access_code: string;
  title: string;
  description?: string;
  subject_code: string;
  cohort_name: string;
  teacher_name: string;
  total_marks: number;
  deadline: string;
  allow_late: boolean;
  is_active: boolean;
  is_online?: boolean;
  resources?: ResourceItem[];
}

function StudentSubmitContent() {
  const params = useParams();
  const router = useRouter();
  const code = (params?.code as string)?.toUpperCase();

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/dashboard/exams");
    }
  };
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [assignment, setAssignment] = useState<AssignmentData | null>(null);
  const [loadingAssignment, setLoadingAssignment] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [notEnrolled, setNotEnrolled] = useState(false);

  // Verified logged-in student identity
  const [studentName, setStudentName] = useState("");
  const [candidateNumber, setCandidateNumber] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const { toast } = useToast();

  // Cool 2-second processing state on file drop/select
  const [isProcessingFile, setIsProcessingFile] = useState(false);

  // Submit states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [isReplacing, setIsReplacing] = useState(false);
  const [submittedTimestamp, setSubmittedTimestamp] = useState<string | null>(null);
  const [submittedFileName, setSubmittedFileName] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch Assignment Details (requires authenticated & enrolled user)
  useEffect(() => {
    if (!code || authLoading) return;

    if (!isAuthenticated) {
      setAuthRequired(true);
      setLoadingAssignment(false);
      return;
    }

    let isMounted = true;
    async function loadAssignment() {
      try {
        setLoadingAssignment(true);
        setFetchError(null);
        setAuthRequired(false);
        setNotEnrolled(false);

        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch(`/api/assignments?code=${encodeURIComponent(code)}`, { headers });
        const data = await res.json().catch(() => ({}));

        if (res.status === 401 || data?.auth_required) {
          if (isMounted) {
            setAuthRequired(true);
            setFetchError(data?.error || "Please sign in to access this submission link.");
          }
          return;
        }

        if (res.status === 403 || data?.not_enrolled) {
          if (isMounted) {
            setNotEnrolled(true);
            setFetchError(data?.error || "You are not enrolled in this cohort.");
          }
          return;
        }

        if (!res.ok) {
          throw new Error(data?.error || data?.detail || `Server returned ${res.status}`);
        }

        if (isMounted) {
          setAssignment(data.assignment);
          if (data.student) {
            setStudentName(data.student.name || user?.full_name || "");
            setCandidateNumber(data.student.candidate_number || "");
          } else if (user) {
            setStudentName(user.full_name || "");
            setCandidateNumber(user.candidate_number || "");
          }

          if (data.existing_submission) {
            setSubmitSuccess(true);
            setSubmittedTimestamp(
              data.existing_submission.created_at
                ? new Date(data.existing_submission.created_at).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : "Submitted"
            );
            const fp = data.existing_submission.file_path || "";
            setSubmittedFileName(fp ? fp.split("/").pop() || "Submitted Answer Paper" : "Submitted Answer Paper");
          }
        }
      } catch (err: unknown) {
        if (isMounted) {
          setFetchError(err instanceof Error ? err.message : "Failed to load assignment");
        }
      } finally {
        if (isMounted) {
          setLoadingAssignment(false);
        }
      }
    }

    loadAssignment();
    return () => {
      isMounted = false;
    };
  }, [code, authLoading, isAuthenticated, user]);

  // Handle file select & preview with 2-second CatLoader animation
  const handleFile = (file: File) => {
    const validTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!validTypes.includes(file.type)) {
      setSubmitError("Please upload a PDF or image file (JPEG, PNG, WEBP).");
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setSubmitError("File is too large. Maximum file size is 50MB.");
      return;
    }

    setSubmitError(null);
    setIsProcessingFile(true);

    // Show CatLoader for 2 seconds to scan/verify document
    setTimeout(() => {
      setSelectedFile(file);
      if (file.type.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        setFilePreviewUrl(url);
      } else {
        setFilePreviewUrl(null);
      }
      setIsProcessingFile(false);
    }, 2000);
  };

  const handleRemoveFile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedFile(null);
    setFilePreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      setSubmitError("Please sign in with your student account to submit.");
      return;
    }
    if (!selectedFile) {
      setSubmitError("Please select or drop your homework file.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const formData = new FormData();
      formData.append("code", code);
      formData.append("file", selectedFile);

      let res = await fetch(`/api/assignments/submit?code=${encodeURIComponent(code)}`, {
        method: "POST",
        headers,
        body: formData,
      });

      if (!res.ok && res.status === 404) {
        res = await fetch(`/api/assignments/${encodeURIComponent(code)}/submit`, {
          method: "POST",
          headers,
          body: formData,
        });
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || data?.detail || `Submission failed with status ${res.status}`);
      }

      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setSubmitSuccess(true);
      setIsReplacing(false);
      setSubmittedTimestamp(timeStr);
      setSubmittedFileName(selectedFile.name);
      setSelectedFile(null);
      setFilePreviewUrl(null);
      toast.success(
        data?.replaced ? "Submission Replaced" : "Homework Received",
        data?.replaced
          ? "Your old PDF and grade/report were removed. Your new PDF is queued for grading."
          : "Your answer paper has been uploaded and queued."
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Submission error occurred.";
      setSubmitError(errMsg);
      toast.error("Submission Failed", errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Deadline calculation
  const isPastDeadline = assignment?.deadline ? new Date() > new Date(assignment.deadline) : false;

  if (loadingAssignment) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <CatLoader size="lg" text="Loading assignment portal..." />
      </div>
    );
  }

  if (authRequired) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-4xl bg-surface border border-border/80 shadow-xl text-center">
          <div className="w-14 h-14 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center mb-4">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="text-xl font-extrabold text-foreground mb-2">Student Sign-In Required</h1>
          <p className="text-xs text-muted mb-6 leading-relaxed">
            This submission dropzone (<span className="font-mono font-bold text-foreground">{code}</span>) is restricted to enrolled students. Please sign in with your MarkWise student account to continue.
          </p>
          <Link
            href="/login"
            className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md inline-block cursor-pointer"
          >
            Sign In to Submit
          </Link>
        </div>
      </div>
    );
  }

  if (notEnrolled) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-4xl bg-surface border border-border/80 shadow-xl text-center">
          <div className="w-14 h-14 rounded-full bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center mb-4">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z" />
            </svg>
          </div>
          <h1 className="text-xl font-extrabold text-foreground mb-2">Cohort Enrollment Required</h1>
          <p className="text-xs text-muted mb-6 leading-relaxed">
            {fetchError || "You are not enrolled in the cohort for this assignment. Join the cohort with your teacher's code first."}
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              href="/dashboard/cohorts"
              className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md inline-block cursor-pointer"
            >
              Go to My Cohorts
            </Link>
            <Link
              href="/dashboard/exams"
              className="px-5 py-2.5 rounded-full bg-background border border-border text-xs font-bold text-foreground hover:bg-surface-hover transition-all"
            >
              Back to Exams
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (fetchError || !assignment) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-4xl bg-surface border border-border/80 shadow-xl text-center">
          <div className="w-14 h-14 rounded-full bg-destructive/10 text-destructive mx-auto flex items-center justify-center text-xl font-black mb-4">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-xl font-extrabold text-foreground mb-2">Assignment Not Found</h1>
          <p className="text-xs text-muted mb-3">
            The assignment code <span className="font-mono font-bold text-foreground">{code || "N/A"}</span> may be invalid, expired, or deleted by the instructor.
          </p>
          {fetchError && (
            <div className="mb-6 p-3 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-[11px] font-mono text-left break-all">
              Debug Error: {fetchError}
            </div>
          )}
          <a
            href="/"
            className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md inline-block cursor-pointer"
          >
            Go to MarkWise Home
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground py-8 px-4 sm:px-6 lg:px-8 flex flex-col items-center justify-center">
      
      {/* Top Navbar: Back Button + Official Transparent Logo + Teacher Pill + Access Code */}
      <div className="w-full max-w-2xl flex items-center justify-between mb-6 gap-3">
        {/* Left: Back + Brand */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hover:bg-surface-hover border border-border text-xs font-bold text-foreground transition-all shadow-2xs cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
            </svg>
            <span>Back</span>
          </button>

          <div className="relative h-9 w-9 flex items-center justify-center shrink-0">
            <Image
              src="/logo.png"
              alt="MarkWise Logo"
              width={38}
              height={38}
              style={{ width: "auto", height: "auto" }}
              className="object-contain"
              priority
            />
          </div>
          <span className="font-extrabold text-xl tracking-tight text-foreground font-title">
            Mark<span className="text-primary">Wise</span>
          </span>
          <span className="hidden sm:inline-flex text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-primary/10 text-primary">
            Student Portal
          </span>
        </div>

        {/* Right Section: Instructor Pill + Code Badge */}
        <div className="flex items-center gap-2">
          {assignment.teacher_name && (
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-hover border border-border text-[11px] font-medium text-muted">
              <svg className="w-3.5 h-3.5 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span>By <strong className="text-foreground">{assignment.teacher_name}</strong></span>
            </div>
          )}

          <div className="text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-surface border border-border text-foreground shadow-2xs">
            {assignment.access_code}
          </div>
        </div>
      </div>

      <div className="w-full max-w-2xl bg-surface rounded-4xl border border-border/80 shadow-2xl overflow-hidden">
        
        {/* Hero Card Header */}
        <div className="p-7 sm:p-8 border-b border-border/70 bg-gradient-to-br from-surface via-surface to-secondary-light/40">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="px-3 py-1 rounded-full bg-secondary text-secondary-foreground text-xs font-bold shadow-xs">
              {assignment.cohort_name}
            </span>
            <span className="px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-extrabold">
              {assignment.subject_code}
            </span>
            {isPastDeadline && (
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                assignment.allow_late
                  ? "bg-amber-500/15 text-amber-600"
                  : "bg-destructive/15 text-destructive"
              }`}>
                {assignment.allow_late ? "Late Allowed" : "Closed"}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mb-2">
            {assignment.title}
          </h1>

          {assignment.description && (
            <p className="text-xs text-muted leading-relaxed mb-4">
              {assignment.description}
            </p>
          )}

          {/* Attached Resources (PDFs & Links) */}
          {Array.isArray(assignment.resources) && assignment.resources.length > 0 && (
            <div className="mb-4 p-3.5 rounded-2xl bg-surface-hover/70 border border-border space-y-2">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                Attached Resources ({assignment.resources.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {assignment.resources.map((res) => (
                  <div
                    key={res.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-border text-xs font-bold text-foreground"
                  >
                    <span className={res.kind === "pdf" ? "text-rose-600 text-[10px]" : "text-primary text-[10px]"}>
                      {res.kind === "pdf" ? "PDF" : "LINK"}
                    </span>
                    <span className="truncate max-w-[180px]">{res.title}</span>
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-primary hover:underline ml-1"
                    >
                      View
                    </a>
                    {res.kind === "pdf" && (
                      <a
                        href={`${res.url}${res.url.includes("?") ? "&" : "?"}download=1`}
                        className="text-[10px] text-rose-600 hover:underline"
                      >
                        Download
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Metadata pill row */}
          <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-border/60 text-xs text-muted">
            <div className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span>Teacher: <strong className="text-foreground">{assignment.teacher_name}</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Due: <strong className="text-foreground">{new Date(assignment.deadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Marks: <strong className="text-foreground">{assignment.total_marks} pts</strong></span>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-7 sm:p-8">
          {assignment.is_online === false ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-full bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-xl font-extrabold text-foreground">
                In-Person Assessment
              </h2>
              <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
                This exam/quiz is marked as <strong className="text-foreground">Offline / In-Person</strong>. You do not need to upload anything online.
              </p>
              <button
                type="button"
                onClick={handleBack}
                className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                &larr; Back to My Exams
              </button>
            </div>
          ) : submitSuccess ? (
            /* Success State */
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-6"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center text-3xl font-black mb-4 shadow-xs">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h2 className="text-2xl font-extrabold text-foreground mb-2">
                Homework Submitted!
              </h2>
              <p className="text-xs text-muted max-w-md mx-auto mb-6 leading-relaxed">
                Thank you <strong className="text-foreground">{studentName}</strong>. Your work has been safely received at <span className="font-mono font-bold text-foreground">{submittedTimestamp}</span> and queued for evaluation.
              </p>

              <div className="p-4 rounded-3xl bg-secondary-light/60 border border-secondary/10 max-w-sm mx-auto mb-6 text-left">
                <p className="text-[11px] font-bold text-muted uppercase tracking-wider mb-1">
                  Submission Receipt
                </p>
                <p className="text-xs text-foreground font-semibold flex items-center justify-between">
                  <span>File Name:</span>
                  <span className="font-mono truncate max-w-[180px]">{submittedFileName || selectedFile?.name}</span>
                </p>
                <p className="text-xs text-foreground font-semibold flex items-center justify-between mt-1">
                  <span>Status:</span>
                  <span className="text-primary font-bold">Queued for AI Correction</span>
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-surface-hover border border-border/80 max-w-sm mx-auto flex flex-col items-center justify-center gap-3 text-center">
                {!isPastDeadline && assignment.is_active ? (
                  <>
                    <p className="text-[11px] font-medium text-muted leading-relaxed">
                      Uploaded the wrong file? You can replace your PDF before the deadline. This will remove your old file and any existing grade/report and re-queue the new PDF.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitSuccess(false);
                        setIsReplacing(true);
                        setSelectedFile(null);
                        setFilePreviewUrl(null);
                        setSubmitError(null);
                      }}
                      className="px-4 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all active:scale-95 cursor-pointer"
                    >
                      Replace Submitted PDF
                    </button>
                  </>
                ) : (
                  <div className="flex items-center justify-center gap-2">
                    <svg className="w-3.5 h-3.5 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    <p className="text-[11px] font-bold text-muted">
                      Deadline passed. Your submission is locked.
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          ) : isPastDeadline && !assignment.allow_late ? (
            /* Deadline Expired & Late Not Allowed */
            <div className="text-center py-8">
              <div className="w-14 h-14 rounded-full bg-destructive/10 text-destructive mx-auto flex items-center justify-center mb-3">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-lg font-extrabold text-foreground mb-1">
                Submissions are Closed
              </h2>
              <p className="text-xs text-muted max-w-sm mx-auto">
                The deadline for this assignment passed on {new Date(assignment.deadline).toLocaleString()} and late submissions are not accepted.
              </p>
            </div>
          ) : (
            /* Active Submission Form */
            <form onSubmit={handleSubmit} className="space-y-5">
              {isReplacing && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3">
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                    Replacing your PDF will delete your previous file and any existing grade/report, and re-queue your new PDF for grading.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsReplacing(false);
                      setSubmitSuccess(true);
                      setSelectedFile(null);
                      setFilePreviewUrl(null);
                      setSubmitError(null);
                    }}
                    className="px-3 py-1.5 rounded-full bg-surface border border-border text-[11px] font-bold text-foreground hover:bg-background shrink-0 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
              
              {submitError && (
                <div className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                  {submitError}
                </div>
              )}

              {/* Verified Student Identity (Auto-detected from logged-in account) */}
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-secondary text-white font-black text-xs flex items-center justify-center shrink-0">
                    {(studentName || user?.full_name || "S").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                      Submitting as Enrolled Student
                    </span>
                    <p className="text-sm font-extrabold text-foreground">
                      {studentName || user?.full_name}
                    </p>
                  </div>
                </div>
                {candidateNumber && (
                  <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-surface border border-border text-primary self-start sm:self-center">
                    #{candidateNumber}
                  </span>
                )}
              </div>

              {/* Cool Drag and Drop Zone */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Upload Scanned Homework / Answer Paper <span className="text-destructive">*</span>
                </label>

                {/* Hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFile(e.target.files[0]);
                    }
                  }}
                />

                {isProcessingFile ? (
                  /* 2-Second CatLoader Animation state */
                  <div className="p-8 rounded-3xl border-2 border-secondary/20 bg-secondary-light/40 flex flex-col items-center justify-center text-center animate-in fade-in duration-200">
                    <CatLoader size={90} text="Scanning & Preparing File..." submessage="Analyzing document structure" />
                  </div>
                ) : selectedFile ? (
                  /* Cool Uploaded File Preview Card */
                  <div className="p-5 rounded-3xl border-2 border-emerald-500/40 bg-emerald-50/20 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 w-full sm:w-auto">
                      {filePreviewUrl ? (
                        <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-border shadow-xs shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={filePreviewUrl}
                            alt="Preview"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-secondary text-white flex items-center justify-center shrink-0 shadow-xs">
                          <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-extrabold text-foreground truncate max-w-[200px] sm:max-w-[280px]">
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

                    {/* Action buttons: Replace or Remove */}
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-full bg-surface border border-border hover:bg-surface-hover text-[11px] font-bold text-foreground transition-all cursor-pointer shadow-2xs"
                      >
                        Replace
                      </button>

                      <button
                        type="button"
                        onClick={handleRemoveFile}
                        className="w-8 h-8 rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive flex items-center justify-center transition-all cursor-pointer"
                        title="Remove file"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Standard Empty Dropzone */
                  <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative p-8 rounded-3xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center text-center ${
                      isDragOver
                        ? "border-secondary bg-secondary-light/60 scale-[1.01]"
                        : "border-border hover:border-secondary/40 bg-background/50 hover:bg-background"
                    }`}
                  >
                    <div className="w-14 h-14 rounded-full bg-secondary-light flex items-center justify-center text-secondary mb-3 shadow-2xs">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                    </div>
                    <p className="text-xs font-bold text-foreground">
                      Drag and drop your scanned homework or PDF here
                    </p>
                    <p className="text-[11px] text-muted mt-1">
                      Accepts PDF, JPG, PNG or WEBP (Max 50MB)
                    </p>
                    <span className="mt-3 px-4 py-1.5 rounded-full bg-surface border border-border text-[11px] font-bold text-secondary shadow-xs hover:border-secondary/30">
                      Browse from Computer
                    </span>
                  </div>
                )}
              </div>

              {/* Submit CTA: Solid Eclipse Plum (#26192e) Dark Theme */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    !selectedFile ||
                    !isAuthenticated ||
                    isProcessingFile
                  }
                  className="w-full py-3.5 px-6 rounded-full bg-secondary hover:bg-[#1a1020] disabled:bg-muted-light disabled:text-muted disabled:cursor-not-allowed text-white text-xs font-extrabold shadow-md hover:shadow-lg active:scale-[0.98] transition-all flex items-center justify-center cursor-pointer tracking-wide"
                >
                  {isSubmitting ? (
                    <CatLoader inline size="sm" text="Uploading & Verifying..." />
                  ) : (
                    <span>Submit Assignment &rarr;</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer watermark */}
      <p className="text-[11px] text-muted mt-6 text-center">
        Powered by MarkWise &bull; Automated IGCSE &amp; A-Level Correction Engine
      </p>
    </div>
  );
}

export default function StudentSubmitPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
          <CatLoader size="lg" text="Loading assignment portal..." />
        </div>
      }
    >
      <StudentSubmitContent />
    </Suspense>
  );
}
