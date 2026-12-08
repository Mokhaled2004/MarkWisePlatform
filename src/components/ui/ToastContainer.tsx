"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNotifications, ToastItem, NotificationType } from "@/lib/context/NotificationContext";

function getToastIcon(type: NotificationType) {
  switch (type) {
    case "success":
      // Light purple medallion (Build Complete / Success)
      return (
        <div className="w-9 h-9 rounded-full bg-[#F3ECFB] dark:bg-purple-950/60 border border-[#E4D4F6] dark:border-purple-800/50 text-[#8E51C4] dark:text-purple-300 flex items-center justify-center shrink-0 shadow-xs">
          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
      );
    case "reminder":
      // Light peach/orange medallion (Reminder / Clock)
      return (
        <div className="w-9 h-9 rounded-full bg-[#FFF2EA] dark:bg-orange-950/60 border border-[#FFE0D0] dark:border-orange-800/50 text-[#FF7A30] dark:text-orange-300 flex items-center justify-center shrink-0 shadow-xs">
          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
      );
    case "warning":
      // Light yellow/gold medallion (Mention / Alert)
      return (
        <div className="w-9 h-9 rounded-full bg-[#FEF6E4] dark:bg-amber-950/60 border border-[#FDEAC0] dark:border-amber-800/50 text-[#E09A1B] dark:text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
        </div>
      );
    case "error":
      // Light rose medallion (Error / Failure)
      return (
        <div className="w-9 h-9 rounded-full bg-[#FEEBED] dark:bg-rose-950/60 border border-[#FDCED2] dark:border-rose-800/50 text-[#E53E3E] dark:text-rose-300 flex items-center justify-center shrink-0 shadow-xs">
          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
      );
    case "info":
    default:
      // Light sky blue medallion (New comment / Message)
      return (
        <div className="w-9 h-9 rounded-full bg-[#EBF3FF] dark:bg-sky-950/60 border border-[#D0E2FF] dark:border-sky-800/50 text-[#2F80ED] dark:text-sky-300 flex items-center justify-center shrink-0 shadow-xs">
          <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </div>
      );
  }
}

export function ToastContainer() {
  const { toasts, dismissToast } = useNotifications();

  return (
    <div
      aria-live="polite"
      className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2.5 pointer-events-none max-w-md w-full px-4"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((item: ToastItem) => (
          <motion.div
            key={item.id}
            layout
            initial={{ opacity: 0, y: -25, scale: 0.92, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.88, y: -20, filter: "blur(2px)" }}
            transition={{
              type: "spring",
              stiffness: 420,
              damping: 30,
            }}
            className="pointer-events-auto group relative w-full bg-white/95 dark:bg-[#1E1424]/95 backdrop-blur-md border border-black/[0.06] dark:border-white/[0.08] rounded-full py-2.5 px-3.5 pr-5 shadow-[0_12px_36px_rgba(0,0,0,0.08),0_2px_8px_rgba(0,0,0,0.03)] hover:shadow-xl transition-all flex items-center gap-3.5"
          >
            {/* Colored circular medallion */}
            {getToastIcon(item.type)}

            {/* Text info */}
            <div className="min-w-0 flex-1">
              <h4 className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100 tracking-tight leading-tight line-clamp-1">
                {item.title}
              </h4>
              {item.message && (
                <p className="text-[12px] text-neutral-500 dark:text-neutral-400 font-normal line-clamp-1 leading-snug mt-0.5">
                  {item.message}
                </p>
              )}
            </div>

            {/* Close button on hover */}
            <button
              onClick={() => dismissToast(item.id)}
              className="opacity-0 group-hover:opacity-100 p-1 rounded-full hover:bg-surface-hover text-muted hover:text-foreground transition-all shrink-0 cursor-pointer"
              title="Dismiss"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
