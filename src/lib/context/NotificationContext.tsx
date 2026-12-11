"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/context/AuthContext";

export type NotificationType = "info" | "success" | "warning" | "error" | "reminder";

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  type: NotificationType;
  duration?: number;
  timestamp: number;
}

export interface StoredNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  link?: string | null;
  is_read: boolean;
  created_at: string;
}

interface ToastOptions {
  message?: string;
  duration?: number;
  persist?: boolean;
  link?: string;
}

interface NotificationContextType {
  // Toast API
  toasts: ToastItem[];
  showToast: (options: { title: string; message?: string; type?: NotificationType; duration?: number; persist?: boolean; link?: string }) => string;
  dismissToast: (id: string) => void;
  toast: {
    success: (title: string, message?: string, options?: number | ToastOptions) => string;
    error: (title: string, message?: string, options?: number | ToastOptions) => string;
    info: (title: string, message?: string, options?: number | ToastOptions) => string;
    warning: (title: string, message?: string, options?: number | ToastOptions) => string;
    reminder: (title: string, message?: string, options?: number | ToastOptions) => string;
  };

  // Persistent Notification Center API
  notifications: StoredNotification[];
  unreadCount: number;
  isLoading: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  createPersistentNotification: (options: { title: string; message: string; type?: NotificationType; link?: string }) => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<StoredNotification[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // 1. Toast Management
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({
      title,
      message,
      type = "info",
      duration = 4500,
    }: {
      title: string;
      message?: string;
      type?: NotificationType;
      duration?: number;
    }) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newToast: ToastItem = {
        id,
        title,
        message,
        type,
        duration,
        timestamp: Date.now(),
      };

      setToasts((prev) => [newToast, ...prev].slice(0, 5)); // Keep max 5 toasts on screen

      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }

      return id;
    },
    [dismissToast]
  );

  const toast = {
    success: (title: string, message?: string, options?: number | ToastOptions) => {
      const opts = typeof options === "number" ? { duration: options, persist: false } : options;
      if (opts?.persist) {
        createPersistentNotification({ title, message: message || "", type: "success", link: opts.link });
        return "";
      }
      return showToast({ title, message, type: "success", duration: opts?.duration });
    },
    error: (title: string, message?: string, options?: number | ToastOptions) => {
      const opts = typeof options === "number" ? { duration: options, persist: false } : options;
      if (opts?.persist) {
        createPersistentNotification({ title, message: message || "", type: "error", link: opts.link });
        return "";
      }
      return showToast({ title, message, type: "error", duration: opts?.duration });
    },
    info: (title: string, message?: string, options?: number | ToastOptions) => {
      const opts = typeof options === "number" ? { duration: options, persist: false } : options;
      if (opts?.persist) {
        createPersistentNotification({ title, message: message || "", type: "info", link: opts.link });
        return "";
      }
      return showToast({ title, message, type: "info", duration: opts?.duration });
    },
    warning: (title: string, message?: string, options?: number | ToastOptions) => {
      const opts = typeof options === "number" ? { duration: options, persist: false } : options;
      if (opts?.persist) {
        createPersistentNotification({ title, message: message || "", type: "warning", link: opts.link });
        return "";
      }
      return showToast({ title, message, type: "warning", duration: opts?.duration });
    },
    reminder: (title: string, message?: string, options?: number | ToastOptions) => {
      const opts = typeof options === "number" ? { duration: options, persist: false } : options;
      if (opts?.persist) {
        createPersistentNotification({ title, message: message || "", type: "reminder", link: opts.link });
        return "";
      }
      return showToast({ title, message, type: "reminder", duration: opts?.duration });
    },
  };

  // 2. Persistent Database Notifications
  const refreshNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      setIsLoading(true);
      const res = await fetch(`/api/notifications?user_id=${encodeURIComponent(user.id)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch (e) {
      console.warn("Could not load notifications:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    refreshNotifications();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      refreshNotifications();
    }, 15000);
    const onVis = () => {
      if (document.visibilityState === "visible") refreshNotifications();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refreshNotifications]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, is_read: true }),
      });
    } catch (e) {
      console.warn("Failed to mark notification as read:", e);
    }
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    if (!user?.id) return;
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id, mark_all: true }),
      });
    } catch (e) {
      console.warn("Failed to mark all notifications as read:", e);
    }
  };

  const deleteNotification = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    try {
      await fetch(`/api/notifications?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch (e) {
      console.warn("Failed to delete notification:", e);
    }
  };

  const createPersistentNotification = async (options: {
    title: string;
    message: string;
    type?: NotificationType;
    link?: string;
  }) => {
    const targetUserId = user?.id || "usr_teacher_default";
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: targetUserId,
          title: options.title,
          message: options.message,
          type: options.type || "info",
          link: options.link || null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.notification) {
        setNotifications((prev) => [data.notification, ...prev]);
        // Also fire a live toast
        showToast({
          title: options.title,
          message: options.message,
          type: options.type || "info",
        });
      }
    } catch (e) {
      console.warn("Failed to create notification:", e);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <NotificationContext.Provider
      value={{
        toasts,
        showToast,
        dismissToast,
        toast,
        notifications,
        unreadCount,
        isLoading,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        createPersistentNotification,
        refreshNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return context;
}

export function useToast() {
  const { toast, showToast, dismissToast } = useNotifications();
  return { toast, showToast, dismissToast };
}
