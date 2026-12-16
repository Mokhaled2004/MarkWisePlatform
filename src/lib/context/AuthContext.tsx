"use client";

import React, { createContext, useContext, useEffect, useState, useMemo } from "react";
import { AuthUser, AuthResponse, LoginCredentials, RegisterData, loginApi, registerApi, clearSession, getStoredUser } from "@/lib/api/auth";
import { syncExistingPushSubscription, unsubscribeFromPushNotifications } from "@/lib/push-client";

interface AuthContextType {
  user: AuthUser | null;
  role: "teacher" | "student" | "parent";
  isTeacher: boolean;
  isStudent: boolean;
  isParent: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthResponse>;
  register: (data: RegisterData) => Promise<AuthResponse>;
  logout: () => void;
  updateUser: (patch: Partial<AuthUser>) => void;
  setDemoTeacherSession: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Initialize from localStorage on mount & normalize role
  useEffect(() => {
    try {
      const stored = getStoredUser();
      if (stored) {
        if (stored.role !== "student" && stored.role !== "parent") {
          stored.role = "teacher";
          if (!stored.teacher_code) {
            stored.teacher_code = "TEA-9821";
          }
          localStorage.setItem("markwise_user", JSON.stringify(stored));
        }
        setUser(stored);
      }
    } catch (e) {
      console.error("Failed to parse stored user", e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = async (credentials: LoginCredentials) => {
    setIsLoading(true);
    try {
      const response = await loginApi(credentials);
      if (response.user.role !== "student" && response.user.role !== "parent") {
        response.user.role = "teacher";
        if (!response.user.teacher_code) {
          response.user.teacher_code = "TEA-9821";
        }
      }
      setUser(response.user);
      void syncExistingPushSubscription(response.user.id);
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: RegisterData) => {
    setIsLoading(true);
    try {
      const response = await registerApi(data);
      if (response.user.role !== "student" && response.user.role !== "parent") {
        response.user.role = "teacher";
        if (!response.user.teacher_code) {
          response.user.teacher_code = "TEA-9821";
        }
      }
      setUser(response.user);
      void syncExistingPushSubscription(response.user.id);
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    const uid = user?.id;
    void unsubscribeFromPushNotifications(uid);
    clearSession();
    setUser(null);
    if (typeof window !== "undefined") {
      window.location.replace("/login");
    }
  };

  const updateUser = (patch: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, ...patch };
      if (typeof window !== "undefined") {
        localStorage.setItem("markwise_user", JSON.stringify(updated));
      }
      return updated;
    });
  };

  // Helper for instant teacher testing
  const setDemoTeacherSession = () => {
    const demoTeacher: AuthUser = {
      id: "usr_teach_demo",
      email: "teacher@markwise.ai",
      full_name: "Dr. Sarah Jenkins",
      role: "teacher",
      teacher_code: "TEA-9821",
      class_name: "IGCSE Mathematics & Physics",
      credits: 250,
      phone_number: "+44 7700 900077",
    };
    if (typeof window !== "undefined") {
      localStorage.setItem("access_token", "demo_jwt_token_teacher");
      localStorage.setItem("markwise_user", JSON.stringify(demoTeacher));
    }
    setUser(demoTeacher);
  };

  const isStudent = user?.role === "student";
  const isParent = user?.role === "parent";
  const isTeacher = !isStudent && !isParent;
  const role: "teacher" | "student" | "parent" = isStudent
    ? "student"
    : isParent
    ? "parent"
    : "teacher";
  const isAuthenticated = !!user;

  const value = useMemo(
    () => ({
      user,
      role,
      isTeacher,
      isStudent,
      isParent,
      isAuthenticated,
      isLoading,
      login,
      register,
      logout,
      updateUser,
      setDemoTeacherSession,
    }),
    [user, role, isTeacher, isStudent, isParent, isAuthenticated, isLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
