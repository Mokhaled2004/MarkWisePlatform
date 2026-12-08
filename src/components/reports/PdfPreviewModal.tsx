"use client";

import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";

interface PdfPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  pdfUrl: string | null;
  fileName: string;
  isLoading: boolean;
}

export function PdfPreviewModal({
  isOpen,
  onClose,
  title,
  subtitle,
  pdfUrl,
  fileName,
  isLoading,
}: PdfPreviewModalProps) {
  const handleDownload = () => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-secondary/50 backdrop-blur-xs"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-5xl h-[88vh] bg-surface rounded-4xl border border-border/80 shadow-2xl z-10 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-foreground truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-xs text-muted truncate">{subtitle}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {pdfUrl && (
                  <>
                    {!pdfUrl.startsWith("blob:") && (
                      <a
                        href={pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 rounded-full bg-background hover:bg-surface-hover border border-border text-xs font-bold text-foreground transition-all"
                      >
                        Open in Tab
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="px-4 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span>Download PDF</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer"
                  aria-label="Close PDF preview"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 bg-background flex items-center justify-center overflow-hidden">
              {isLoading ? (
                <CatLoader size="lg" text="Generating PDF preview..." />
              ) : pdfUrl ? (
                <iframe
                  src={`${pdfUrl}#toolbar=0&navpanes=0`}
                  title={title}
                  className="w-full h-full border-0"
                />
              ) : (
                <p className="text-xs text-muted">Could not load PDF preview.</p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
