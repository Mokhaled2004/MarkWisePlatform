"use client";

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "./AuthContext";

export interface CohortItem {
  id: string;
  name: string;
  session_term: string;
  subject_code: string;
  unit_codes?: string[];
  grading_scale?: string;
  class_code: string;
  is_active: boolean;
  students_count: number;
  average_score: number;
  pending_papers: number;
  created_at?: string;
}

interface CohortContextType {
  cohorts: CohortItem[];
  activeCohort: CohortItem | null;
  activeCohortId: string | null;
  setActiveCohortId: (id: string | null) => void;
  createCohort: (data: {
    name: string;
    session_term: string;
    subject_code?: string;
    unit_codes?: string[];
    grading_scale?: string;
  }) => Promise<CohortItem>;
  joinCohort: (classCode: string) => Promise<{ cohort: CohortItem; already_joined: boolean }>;
  isLoading: boolean;
  refreshCohorts: () => Promise<void>;
}

const CohortContext = createContext<CohortContextType | undefined>(undefined);

export function CohortProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  // Start with empty real array - NO HARDCODED DATA
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [activeCohortId, setActiveCohortIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const rawUser = localStorage.getItem("markwise_user");
      const parsedUser = rawUser ? JSON.parse(rawUser) : null;
      if (parsedUser?.id) {
        return localStorage.getItem(`markwise_active_cohort_${parsedUser.id}`) || null;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState(false);

  // Scope active cohort storage to the currently logged-in user ID
  const storageKey = user?.id ? `markwise_active_cohort_${user.id}` : null;

  // Reset and restore active cohort whenever logged-in user changes (or logs out)
  useEffect(() => {
    if (!user?.id || !storageKey) {
      setCohorts([]);
      setActiveCohortIdState(null);
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      setActiveCohortIdState(saved || null);
    } catch {
      setActiveCohortIdState(null);
    }
  }, [user?.id, storageKey]);

  const setActiveCohortId = useCallback(
    (id: string | null) => {
      setActiveCohortIdState(id);
      if (storageKey) {
        try {
          if (id) {
            localStorage.setItem(storageKey, id);
          } else {
            localStorage.removeItem(storageKey);
          }
        } catch {
          // ignore
        }
      }
      if (user?.id) {
        const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
        if (token) {
          fetch("/api/cohorts", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ active_cohort_id: id }),
          }).catch(() => {});
        }
      }
    },
    [storageKey, user?.id]
  );

  const refreshCohorts = useCallback(async () => {
    if (!user) {
      setCohorts([]);
      return;
    }
    setIsLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/cohorts", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        if (data.cohorts) {
          const mapped: CohortItem[] = data.cohorts.map((c: any) => ({
            id: c.id,
            name: c.name,
            session_term: c.session_term,
            subject_code: c.subject_code,
            unit_codes: Array.isArray(c.unit_codes) ? c.unit_codes : [],
            class_code: c.class_code,
            is_active: c.is_active,
            students_count: c.students_count || 0,
            average_score: c.average_score || 0,
            pending_papers: c.pending_papers || 0,
            created_at: c.created_at,
          }));
          setCohorts(mapped);
          const dbActiveId =
            typeof data.active_cohort_id === "string" &&
            mapped.some((c) => c.id === data.active_cohort_id)
              ? data.active_cohort_id
              : null;

          // Restore DB-persisted active cohort on login, or clear if stale/invalid
          setActiveCohortIdState((prev) => {
            const nextId = dbActiveId || (prev && mapped.some((c) => c.id === prev) ? prev : null);
            if (storageKey) {
              try {
                if (nextId) {
                  localStorage.setItem(storageKey, nextId);
                } else {
                  localStorage.removeItem(storageKey);
                }
              } catch {
                // ignore
              }
            }
            return nextId;
          });
        }
      }
    } catch (e) {
      console.warn("Could not load cohorts from database:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user, storageKey]);

  // Load real cohorts whenever user is authenticated
  useEffect(() => {
    refreshCohorts();
  }, [refreshCohorts]);

  const createCohort = async (data: {
    name: string;
    session_term: string;
    subject_code?: string;
    unit_codes?: string[];
  }): Promise<CohortItem> => {
    setIsLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/cohorts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to create cohort in database.");
      }

      const result = await res.json();
      const newCohort: CohortItem = {
        id: result.cohort.id,
        name: result.cohort.name,
        session_term: result.cohort.session_term,
        subject_code: result.cohort.subject_code,
        unit_codes: Array.isArray(result.cohort.unit_codes) ? result.cohort.unit_codes : [],
        class_code: result.cohort.class_code,
        is_active: true,
        students_count: 0,
        average_score: 0,
        pending_papers: 0,
        created_at: result.cohort.created_at,
      };

      setCohorts((prev) => [newCohort, ...prev]);
      // Automatically activate the newly created cohort
      setActiveCohortId(newCohort.id);
      return newCohort;
    } finally {
      setIsLoading(false);
    }
  };

  const joinCohort = async (classCode: string): Promise<{ cohort: CohortItem; already_joined: boolean }> => {
    setIsLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/cohorts/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ class_code: classCode }),
      });

      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.detail || "Failed to join cohort.");
      }

      const joinedCohort: CohortItem = {
        id: result.cohort.id,
        name: result.cohort.name,
        session_term: result.cohort.session_term,
        subject_code: result.cohort.subject_code,
        unit_codes: Array.isArray(result.cohort.unit_codes) ? result.cohort.unit_codes : [],
        class_code: result.cohort.class_code,
        is_active: result.cohort.is_active ?? true,
        students_count: result.cohort.students_count || 1,
        average_score: result.cohort.average_score || 0,
        pending_papers: result.cohort.pending_papers || 0,
        created_at: result.cohort.created_at,
      };

      setCohorts((prev) => {
        const exists = prev.some((c) => c.id === joinedCohort.id);
        return exists
          ? prev.map((c) => (c.id === joinedCohort.id ? joinedCohort : c))
          : [joinedCohort, ...prev];
      });
      setActiveCohortId(joinedCohort.id);
      return { cohort: joinedCohort, already_joined: Boolean(result.already_joined) };
    } finally {
      setIsLoading(false);
    }
  };

  const activeCohort = useMemo(() => {
    if (!activeCohortId) return null;
    return cohorts.find((c) => c.id === activeCohortId) || null;
  }, [cohorts, activeCohortId]);

  const value = useMemo(
    () => ({
      cohorts,
      activeCohort,
      activeCohortId,
      setActiveCohortId,
      createCohort,
      joinCohort,
      isLoading,
      refreshCohorts,
    }),
    [cohorts, activeCohort, activeCohortId, isLoading, refreshCohorts]
  );

  return <CohortContext.Provider value={value}>{children}</CohortContext.Provider>;
}

export function useCohort() {
  const context = useContext(CohortContext);
  if (!context) {
    throw new Error("useCohort must be used within a CohortProvider");
  }
  return context;
}
