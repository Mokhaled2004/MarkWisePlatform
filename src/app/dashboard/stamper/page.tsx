"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useToast } from "@/lib/context/NotificationContext";
import {
  StampConfig,
  StampStyle,
  StampPosition,
  QrMode,
  CommentTheme,
  CommentFont,
  DEFAULT_STAMP_CONFIG,
  loadStampConfig,
  saveStampConfig,
  renderStampPng,
  applyStampToPdfBytes,
  getStampDimensions,
} from "@/lib/stamper";
import { renderQuestionCardPng } from "@/lib/marked-paper";

const INK_PRESETS = [
  { label: "Crimson Ink", hex: "#d0101c" },
  { label: "Eclipse Plum", hex: "#26192e" },
  { label: "Amber Flare", hex: "#ea580c" },
  { label: "Forest Green", hex: "#047857" },
  { label: "Royal Blue", hex: "#1d4ed8" },
];

const STYLE_OPTIONS: { value: StampStyle; label: string }[] = [
  { value: "studio", label: "Studio QR Stamp" },
  { value: "classic", label: "Classic Box" },
  { value: "double", label: "Double Border" },
  { value: "seal", label: "Circular Seal" },
  { value: "minimal", label: "Minimal" },
];

const POSITION_OPTIONS: { value: StampPosition; label: string }[] = [
  { value: "top-right", label: "Top Right" },
  { value: "top-center", label: "Top Center" },
  { value: "top-left", label: "Top Left" },
  { value: "bottom-right", label: "Bottom Right" },
  { value: "custom", label: "Custom (Drag)" },
];

const THEME_OPTIONS: { value: CommentTheme; label: string; swatch: string }[] = [
  { value: "cream", label: "Warm Cream", swatch: "#fff8e8" },
  { value: "white", label: "Clean White", swatch: "#ffffff" },
  { value: "rose", label: "Soft Rose", swatch: "#fff0f0" },
  { value: "blue", label: "Cool Blue", swatch: "#eef5ff" },
  { value: "mint", label: "Fresh Mint", swatch: "#eefaf2" },
];

const FONT_OPTIONS: { value: CommentFont; label: string }[] = [
  { value: "hand", label: "Handwritten (Kalam)" },
  { value: "neat", label: "Neat Hand (Patrick)" },
  { value: "cursive", label: "Cursive (Caveat)" },
  { value: "printed", label: "Printed (Inter)" },
];

export default function StamperStudioPage() {
  const { user, isTeacher } = useAuth();
  const { toast } = useToast();

  const [config, setConfig] = useState<StampConfig>(DEFAULT_STAMP_CONFIG);
  const [hydrated, setHydrated] = useState(false);

  // Sample / Test values
  const [marks, setMarks] = useState("63");
  const [total, setTotal] = useState("75");
  const [grade, setGrade] = useState("A");

  // Optional direct PDF upload for stamping
  const [pdfFile, setPdfFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");

  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistToDb = async (cfg: StampConfig) => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      if (!token) return;
      await fetch("/api/stamper/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ config: cfg }),
      });
    } catch {
      // ignore network error; localStorage still has latest
    }
  };

  useEffect(() => {
    let active = true;
    const saved = loadStampConfig();
    if (!saved.teacherName && user?.full_name) saved.teacherName = user.full_name;
    if (!saved.teacherEmail && user?.email) saved.teacherEmail = user.email;
    if (!saved.teacherMobile && user?.phone_number) saved.teacherMobile = user.phone_number;
    if (!saved.subText && user?.full_name) saved.subText = `Graded by ${user.full_name}`;
    setConfig(saved);
    setHydrated(true);

    // Sync from Neon DB so settings persist across devices/browsers
    (async () => {
      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        if (!token) return;
        const res = await fetch("/api/stamper/config", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.config && typeof data.config === "object") {
          const merged = { ...DEFAULT_STAMP_CONFIG, ...data.config };
          setConfig(merged);
          saveStampConfig(merged);
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [user?.full_name, user?.email, user?.phone_number]);

  const stampPng = useMemo(() => {
    if (!hydrated) return "";
    return renderStampPng(config, { marks, total, grade });
  }, [hydrated, config, marks, total, grade]);

  const sampleCard = useMemo(() => {
    if (!hydrated) return null;
    return renderQuestionCardPng(
      {
        qLabel: "Question 2",
        awarded: 4,
        total: 7,
        note: "Lost marks in (a) due to arithmetic slip (43.2 instead of 43.4), and in (c)(iii) due to missing reason.",
        parts: [
          { label: "a", awarded: 1, total: 2, feedback: "" },
          { label: "b", awarded: 2, total: 2, feedback: "" },
          { label: "c(i)", awarded: 0, total: 1, feedback: "" },
          { label: "c(ii)", awarded: 1, total: 1, feedback: "" },
          { label: "c(iii)", awarded: 0, total: 1, feedback: "" },
        ],
        pageHint: 2,
      },
      config
    );
  }, [hydrated, config]);

  const updateConfig = (patch: Partial<StampConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveStampConfig(next);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void persistToDb(next);
      }, 600);
      return next;
    });
  };

  const handleSavePreset = async () => {
    setSaveState("saving");
    saveStampConfig(config);
    await persistToDb(config);
    setSaveState("saved");
    toast.success(
      "Studio Preset Saved",
      "Saved to your account! Your QR stamp and comment card style will be applied to Marked PDFs."
    );
    setTimeout(() => setSaveState("idle"), 2000);
  };

  const handleReset = () => {
    const fresh: StampConfig = {
      ...DEFAULT_STAMP_CONFIG,
      teacherName: user?.full_name || "",
      teacherEmail: user?.email || "",
      teacherMobile: user?.phone_number || "",
      subText: user?.full_name ? `Graded by ${user.full_name}` : DEFAULT_STAMP_CONFIG.subText,
    };
    setConfig(fresh);
    saveStampConfig(fresh);
    void persistToDb(fresh);
    toast.info("Studio Reset", "Restored default Marking Studio stamp & card settings.");
  };

  const handleFileChange = async (file?: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Invalid File", "Please upload a PDF file.");
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      setPdfFile({ name: file.name, bytes: new Uint8Array(buf) });
      setPageNumber(1);
      toast.success("PDF Loaded", `${file.name} is ready to stamp.`);
    } catch {
      toast.error("Read Failed", "Could not read the selected PDF.");
    }
  };

  const handleExportStampedPdf = async () => {
    if (!pdfFile) return;
    try {
      setIsExporting(true);
      const stamped = await applyStampToPdfBytes(
        pdfFile.bytes,
        config,
        { marks, total, grade },
        pageNumber
      );
      const blob = new Blob([new Uint8Array(stamped)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pdfFile.name.replace(/\.pdf$/i, "") + "_stamped.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast.success("Stamped PDF Downloaded", a.download);
    } catch (err) {
      toast.error(
        "Stamping Failed",
        err instanceof Error ? err.message : "Could not stamp this PDF."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const overlayStyle = useMemo(() => {
    const { width: sw, height: sh } = getStampDimensions(config);
    const aspect = sh / sw;
    const widthPct = config.sizePct;
    const topPct = (config.topGapMm / 297) * 100;
    const sidePct = (config.sideGapMm / 210) * 100;

    let leftPct = 100 - sidePct - widthPct / 2;
    let centerTopPct = topPct + (widthPct * (210 / 297) * aspect) / 2;

    if (config.position === "top-left") {
      leftPct = sidePct + widthPct / 2;
    } else if (config.position === "top-center") {
      leftPct = 50;
    } else if (config.position === "bottom-right") {
      leftPct = 100 - sidePct - widthPct / 2;
      centerTopPct = 100 - topPct - (widthPct * (210 / 297) * aspect) / 2;
    } else if (config.position === "custom") {
      leftPct = config.customX * 100;
      centerTopPct = config.customY * 100;
    }

    return {
      width: `${widthPct}%`,
      left: `${leftPct}%`,
      top: `${centerTopPct}%`,
      opacity: config.opacityPct / 100,
      transform: `translate(-50%, -50%) rotate(${config.angleDeg}deg)`,
    };
  }, [config]);

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    e.preventDefault();
    const rect = stage.getBoundingClientRect();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const nx = Math.min(Math.max((ev.clientX - rect.left) / rect.width, 0.12), 0.88);
      const ny = Math.min(Math.max((ev.clientY - rect.top) / rect.height, 0.08), 0.92);
      updateConfig({ position: "custom", customX: nx, customY: ny });
    };

    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  if (!isTeacher) {
    return (
      <div className="rounded-3xl bg-surface border border-border p-10 text-center">
        <p className="text-sm font-bold text-foreground">Teacher Access Only</p>
        <p className="text-xs text-muted mt-1">Stamper Studio is available for teacher accounts.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              Teacher Studio
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Stamper &amp; Marking Studio
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            Customize your QR teacher stamp and question comment cards. Applied automatically to every Marked PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saveState === "saving"}
            onClick={handleSavePreset}
            className={`h-10 px-5 rounded-full text-xs font-bold shadow-xs transition-all duration-200 cursor-pointer flex items-center gap-2 active:scale-95 ${
              saveState === "saved"
                ? "bg-success text-white scale-105 shadow-md shadow-success/25"
                : "bg-secondary hover:bg-[#1c1122] text-white hover:shadow-md"
            }`}
          >
            {saveState === "saving" ? (
              <>
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
                  <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                <span>Saving...</span>
              </>
            ) : saveState === "saved" ? (
              <>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>Saved!</span>
              </>
            ) : (
              <span>Save Studio Preset</span>
            )}
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Paper Preview & Direct PDF Stamper */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                  Live Test &amp; Direct PDF Stamper
                </h2>
                <p className="text-[11px] text-muted mt-0.5">
                  Drag the final stamp on the preview below to set a custom position.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-full bg-background hover:bg-surface-hover border border-border text-xs font-bold text-foreground transition-all cursor-pointer"
                >
                  {pdfFile ? "Change PDF" : "Upload PDF to Stamp"}
                </button>
                {pdfFile && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExportStampedPdf}
                    className="px-4 py-2 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isExporting ? "Stamping..." : "Download Stamped PDF"}
                  </button>
                )}
              </div>
            </div>

            {pdfFile && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-primary-light/60 border border-primary/20 text-xs">
                <span className="font-bold text-foreground truncate">
                  Loaded: {pdfFile.name}
                </span>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold text-muted">Page #</label>
                  <input
                    type="number"
                    min={1}
                    value={pageNumber}
                    onChange={(e) => setPageNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 px-2.5 py-1 rounded-full bg-surface border border-border text-xs font-bold text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setPdfFile(null)}
                    className="text-[11px] font-bold text-muted hover:text-destructive cursor-pointer ml-1"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Sample Marks
                </label>
                <input
                  value={marks}
                  onChange={(e) => setMarks(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-sm font-extrabold text-center text-foreground"
                  placeholder="63"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Out Of
                </label>
                <input
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-sm font-extrabold text-center text-foreground"
                  placeholder="75"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Grade
                </label>
                <input
                  value={grade}
                  onChange={(e) => setGrade(e.target.value.toUpperCase())}
                  maxLength={3}
                  disabled={!config.showGrade}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-sm font-extrabold text-center text-foreground uppercase disabled:opacity-40"
                  placeholder="A"
                />
              </div>
            </div>
          </div>

          {/* A4 Paper Stage showing Final QR Stamp + Live Comment Card */}
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs">
            <div
              ref={stageRef}
              className="relative mx-auto w-full max-w-[540px] aspect-[210/297] bg-white rounded-xl border border-border/80 shadow-md overflow-hidden select-none"
            >
              <div className="p-6 sm:p-8 space-y-5 text-secondary/70 pointer-events-none">
                <div className="border-b-2 border-secondary/20 pb-3">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-muted">
                    MarkWise Diagnostic Assessment
                  </div>
                  <div className="text-base font-extrabold text-secondary mt-0.5">
                    Statistics S1 — Mock Paper
                  </div>
                  <div className="text-[11px] text-muted mt-1">
                    Candidate: Sample Student · #089
                  </div>
                </div>

                {[1, 2].map((q) => (
                  <div key={q} className="space-y-2">
                    <div className="text-xs font-bold text-secondary/80">
                      Question {q}
                    </div>
                    <div className="h-2.5 w-11/12 rounded bg-muted-light" />
                    <div className="h-2.5 w-9/12 rounded bg-muted-light" />
                    <div className="h-14 w-full rounded-lg border border-dashed border-border/80 bg-background/50" />
                  </div>
                ))}
              </div>

              {/* Live Sample Question Comment Card */}
              {sampleCard && (
                <div
                  className="absolute right-6 bottom-6 pointer-events-none"
                  style={{ width: `${Math.min(58, (config.commentCardWidth / 595) * 100)}%` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sampleCard.dataUrl}
                    alt="Sample question comment card"
                    className="w-full h-auto drop-shadow-xs"
                  />
                </div>
              )}

              {/* Draggable Final Stamp Overlay */}
              {stampPng && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={stampPng}
                  alt="Stamp preview overlay"
                  draggable={false}
                  onPointerDown={handleOverlayPointerDown}
                  style={overlayStyle}
                  className="absolute cursor-grab active:cursor-grabbing touch-none select-none"
                />
              )}
            </div>
          </div>
        </div>

        {/* Right: Studio Controls */}
        <div className="lg:col-span-5 space-y-5">
          {/* Isolated Final Stamp Preview */}
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Final Stamp Preview
              </h2>
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] font-bold text-muted hover:text-primary cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
            <div className="rounded-2xl bg-white border border-border/70 p-4 flex items-center justify-center min-h-[120px]">
              {stampPng && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={stampPng}
                  alt="Custom stamp preview"
                  className="max-h-28 w-auto object-contain"
                />
              )}
            </div>
          </div>

          {/* Teacher & QR Code */}
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs space-y-3.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
              Teacher &amp; QR Code
            </h2>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                Teacher Name
              </label>
              <input
                value={config.teacherName}
                onChange={(e) => updateConfig({ teacherName: e.target.value })}
                className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
                placeholder="e.g. Ms. Sara Ahmed"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Mobile
                </label>
                <input
                  value={config.teacherMobile}
                  onChange={(e) => updateConfig({ teacherMobile: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
                  placeholder="+20 10..."
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  WhatsApp (with code)
                </label>
                <input
                  value={config.teacherWhatsApp}
                  onChange={(e) => updateConfig({ teacherWhatsApp: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
                  placeholder="+2010..."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={config.teacherEmail}
                  onChange={(e) => updateConfig({ teacherEmail: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
                  placeholder="teacher@school.edu"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  QR Code Opens
                </label>
                <select
                  value={config.qrMode}
                  onChange={(e) => updateConfig({ qrMode: e.target.value as QrMode })}
                  className="w-full px-3 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
                >
                  <option value="vcard">Contact Card (vCard)</option>
                  <option value="wa">WhatsApp Chat</option>
                  <option value="none">No QR Code</option>
                </select>
              </div>
            </div>
          </div>

          {/* Comment Card Style */}
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs space-y-3.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
              Question Comment Card Style
            </h2>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1.5">
                Card Background
              </label>
              <div className="flex flex-wrap gap-2">
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => updateConfig({ commentTheme: t.value })}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-all ${
                      config.commentTheme === t.value
                        ? "border-secondary ring-2 ring-secondary/20 text-foreground"
                        : "border-border text-muted hover:text-foreground"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: t.swatch }}
                    />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                Comment Font
              </label>
              <select
                value={config.commentFont}
                onChange={(e) => updateConfig({ commentFont: e.target.value as CommentFont })}
                className="w-full px-3 py-2 rounded-2xl bg-background border border-border text-xs font-bold text-foreground"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] font-bold text-muted mb-1">
                  <span>Text Size</span>
                  <span className="text-foreground">{config.commentFontSize} pt</span>
                </div>
                <input
                  type="range"
                  min={7}
                  max={14}
                  step={0.5}
                  value={config.commentFontSize}
                  onChange={(e) => updateConfig({ commentFontSize: Number(e.target.value) })}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold text-muted mb-1">
                  <span>Card Width</span>
                  <span className="text-foreground">{config.commentCardWidth} pt</span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={380}
                  step={10}
                  value={config.commentCardWidth}
                  onChange={(e) => updateConfig({ commentCardWidth: Number(e.target.value) })}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Stamp Frame, Mode & Placement */}
          <div className="rounded-3xl bg-surface border border-border p-5 shadow-2xs space-y-4">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
              Final Stamp Style &amp; Placement
            </h2>

            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateConfig({ style: opt.value })}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                    config.style === opt.value
                      ? "bg-secondary text-white border-secondary"
                      : "bg-background text-foreground border-border hover:bg-surface-hover"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updateConfig({ showGrade: !config.showGrade })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  config.showGrade
                    ? "bg-secondary text-white border-secondary"
                    : "bg-background text-muted border-border"
                }`}
              >
                {config.showGrade ? "✓ Exam Mode (with Grade)" : "Homework Mode (no Grade)"}
              </button>
              <button
                type="button"
                onClick={() => updateConfig({ wornEffect: !config.wornEffect })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  config.wornEffect
                    ? "bg-secondary text-white border-secondary"
                    : "bg-background text-muted border-border"
                }`}
              >
                {config.wornEffect ? "✓ Worn Ink" : "Worn Ink"}
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1.5">
                Ink Color
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {INK_PRESETS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => updateConfig({ color: c.hex })}
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      config.color.toLowerCase() === c.hex.toLowerCase()
                        ? "scale-110 ring-2 ring-offset-2 ring-secondary border-white"
                        : "border-white/80 hover:scale-105"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <label
                  title="Custom ink color"
                  className="relative w-7 h-7 rounded-full border-2 border-dashed border-muted/60 hover:border-secondary flex items-center justify-center cursor-pointer transition-transform hover:scale-105 bg-background text-muted hover:text-secondary overflow-hidden"
                >
                  <svg className="w-3.5 h-3.5 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 5v14m-7-7h14" />
                  </svg>
                  <input
                    type="color"
                    value={config.color}
                    onChange={(e) => updateConfig({ color: e.target.value })}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {POSITION_OPTIONS.map((pos) => (
                <button
                  key={pos.value}
                  type="button"
                  onClick={() => updateConfig({ position: pos.value })}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                    config.position === pos.value
                      ? "bg-secondary text-white border-secondary"
                      : "bg-background text-muted border-border hover:text-foreground"
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-[11px] font-bold text-muted mb-1">
                  <span>Stamp Size</span>
                  <span className="text-foreground">{config.sizePct}%</span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={60}
                  value={config.sizePct}
                  onChange={(e) => updateConfig({ sizePct: Number(e.target.value) })}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-bold text-muted mb-1">
                  <span>Tilt Angle</span>
                  <span className="text-foreground">{config.angleDeg}°</span>
                </div>
                <input
                  type="range"
                  min={-15}
                  max={15}
                  step={0.5}
                  value={config.angleDeg}
                  onChange={(e) => updateConfig({ angleDeg: Number(e.target.value) })}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
