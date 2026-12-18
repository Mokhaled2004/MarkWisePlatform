"use client";

import React, { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useNotifications, StoredNotification, NotificationType } from "@/lib/context/NotificationContext";
import { useAuth } from "@/lib/context/AuthContext";
import {
  getActivePushSubscription,
  isPushSupported,
  subscribeToPushNotifications,
  syncExistingPushSubscription,
  unsubscribeFromPushNotifications,
} from "@/lib/push-client";

function getNotificationMedallion(type: NotificationType) {
  switch (type) {
    case "success":
      return (
        <div className="w-8 h-8 rounded-full bg-purple-50 border border-purple-200/80 text-purple-700 flex items-center justify-center shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
      );
    case "reminder":
    case "warning":
      return (
        <div className="w-8 h-8 rounded-full bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
      );
    case "error":
      return (
        <div className="w-8 h-8 rounded-full bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
      );
    case "info":
    default:
      return (
        <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </div>
      );
  }
}

function formatRelativeTime(dateString: string) {
  try {
    const diffMs = Date.now() - new Date(dateString).getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  } catch {
    return "";
  }
}

export function NotificationBell() {
  const pathname = usePathname();
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    toast,
  } = useNotifications();

  const visibleNotifications = notifications.filter((n) => !n.is_read);

  const [isOpen, setIsOpen] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user?.id || !isPushSupported()) return;
    getActivePushSubscription().then((sub) => {
      setPushEnabled(Boolean(sub));
    });
    void syncExistingPushSubscription(user.id);
  }, [user?.id]);

  const handleToggleDevicePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await unsubscribeFromPushNotifications(user?.id);
        setPushEnabled(false);
        toast.info("Device Alerts Off", "This device will no longer receive lock-screen alerts.");
      } else {
        const res = await subscribeToPushNotifications(user?.id);
        if (res.ok) {
          setPushEnabled(true);
          toast.success("Device Alerts Enabled", "You will receive alerts on this device while logged in.");
        } else {
          toast.warning("Could Not Enable Alerts", res.reason || "Check browser notification permissions.");
        }
      }
    } finally {
      setPushBusy(false);
    }
  };

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!pathname?.startsWith("/dashboard")) {
    return null;
  }

  return (
    <div ref={containerRef} className="fixed top-2.5 right-4 md:top-6 md:right-6 z-40">
      
      {/* Floating Bell Trigger Button (Matches the User's Screenshot) */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white dark:bg-[#1E1424] hover:bg-neutral-50 dark:hover:bg-[#2A1D33] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_25px_rgba(0,0,0,0.08)] hover:shadow-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 group"
        aria-label="Toggle notifications"
      >
        <svg
          className="w-5 h-5 text-[#26192E] dark:text-neutral-200 group-hover:scale-105 transition-transform"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {/* Red Unread Count Badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#FF3B30] text-white font-extrabold text-[10px] flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#1E1424]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Floating Notification Popover Drawer (Opens downward from top-right) */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ type: "spring", duration: 0.25 }}
            className="absolute top-14 right-0 w-84 sm:w-96 rounded-3xl bg-surface/98 backdrop-blur-md border border-border shadow-2xl overflow-hidden p-4 space-y-3 z-50 max-h-[75vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-border/80 px-1">
              <div>
                <h3 className="text-sm font-black text-foreground tracking-tight">
                  Notifications
                </h3>
                <p className="text-[11px] text-muted">
                  {unreadCount > 0 ? `${unreadCount} unread updates` : "All caught up"}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {isPushSupported() && (
                  <div className="relative group/toggle">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pushEnabled}
                      onClick={handleToggleDevicePush}
                      disabled={pushBusy}
                      aria-label={
                        pushEnabled
                          ? "Disable lock-screen and browser notifications"
                          : "Enable lock-screen and browser notifications"
                      }
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-surface-hover border border-border hover:border-primary/40 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <span className="text-[10px] font-bold text-muted">
                        Alerts
                      </span>
                      <span
                        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                          pushEnabled ? "bg-emerald-500" : "bg-neutral-300 dark:bg-neutral-600"
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                            pushEnabled ? "translate-x-3.5" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                    </button>
                    <div className="pointer-events-none opacity-0 group-hover/toggle:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-[#1E1424] text-white text-[10px] leading-snug px-2.5 py-2 shadow-xl z-50">
                      {pushEnabled
                        ? "Alerts enabled: lock-screen & browser notifications will be sent to this device. Click to turn off."
                        : "Enable notifications to be sent to this device (desktop & mobile lock screen) when grading finishes."}
                    </div>
                  </div>
                )}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            {/* Notification List */}
            <div className="overflow-y-auto no-scrollbar flex-1 space-y-2 pr-0.5">
              {visibleNotifications.length === 0 ? (
                <div className="py-10 text-center text-muted">
                  <div className="w-10 h-10 rounded-full bg-surface-hover text-muted mx-auto flex items-center justify-center mb-2">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <p className="text-xs font-bold text-foreground">No unread notifications</p>
                  <p className="text-[11px] text-muted mt-0.5">New updates and submissions will appear here.</p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {visibleNotifications.map((n: StoredNotification) => (
                    <motion.div
                      key={n.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 56, height: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0, overflow: "hidden" }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      onClick={() => markAsRead(n.id)}
                      className="group relative p-3 rounded-2xl border transition-colors flex items-start gap-3 cursor-pointer bg-secondary-light/40 hover:bg-secondary-light/70 border-secondary/20 shadow-2xs"
                    >
                      {/* Left Medallion */}
                      {getNotificationMedallion(n.type)}

                      {/* Content */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-black truncate text-foreground">
                            {n.title}
                          </span>
                          <span className="text-[10px] text-muted shrink-0 font-medium leading-tight">
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                        <div className="flex items-end justify-between gap-2 mt-0.5">
                          <p className="text-[11px] text-muted line-clamp-2 leading-relaxed flex-1">
                            {n.message}
                          </p>
                          {/* Mark as read (Eye icon) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsRead(n.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded-full hover:bg-surface-hover text-muted hover:text-foreground transition-all shrink-0 cursor-pointer"
                            title="Mark as read"
                            aria-label="Mark as read"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
