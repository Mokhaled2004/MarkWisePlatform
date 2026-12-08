"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: string;
  itemLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
  isLoading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  itemLabel,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  isLoading = false,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isLoading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isLoading, onClose]);

  const iconStyle =
    variant === "danger"
      ? "bg-destructive/10 text-destructive border-destructive/20"
      : variant === "warning"
      ? "bg-primary-light text-primary border-primary/25"
      : "bg-secondary-light text-secondary border-secondary/20";

  const confirmBtnStyle =
    variant === "danger"
      ? "bg-destructive hover:opacity-90 text-white"
      : variant === "warning"
      ? "bg-primary hover:bg-primary-hover text-white"
      : "bg-secondary hover:bg-secondary-hover text-white";

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!isLoading) onClose();
            }}
            className="fixed inset-0 bg-secondary/45 backdrop-blur-xs"
          />

          {/* Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-3xl bg-surface border border-border p-6 shadow-2xl space-y-4"
          >
            {/* Header Row: Icon + Title + Close */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${iconStyle}`}
                >
                  {variant === "danger" ? (
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                  )}
                </div>
                <h3 className="text-base font-extrabold text-foreground leading-snug truncate">
                  {title}
                </h3>
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted hover:text-foreground transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                &times;
              </button>
            </div>

            {/* Full-width body */}
            {description && (
              <p className="text-xs text-muted leading-relaxed">
                {description}
              </p>
            )}

            {itemLabel && (
              <div className="w-full px-3.5 py-2.5 rounded-2xl bg-background border border-border/80 text-xs font-bold text-foreground truncate">
                {itemLabel}
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/70">
              <button
                type="button"
                disabled={isLoading}
                onClick={onClose}
                className="px-4 py-2 rounded-full bg-background border border-border text-xs font-bold text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={onConfirm}
                className={`px-5 py-2 rounded-full text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 ${confirmBtnStyle}`}
              >
                {isLoading ? "Processing..." : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
