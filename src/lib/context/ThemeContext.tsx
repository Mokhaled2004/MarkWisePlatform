"use client";

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { usePathname } from "next/navigation";
import { flushSync } from "react-dom";

export type AppTheme = "warm" | "violet" | "mint";

export const APP_THEMES: Array<{ id: AppTheme; label: string; swatch: string }> = [
  { id: "warm", label: "Warm Orange", swatch: "#ff8c12" },
  { id: "violet", label: "Violet", swatch: "#6d28d9" },
  { id: "mint", label: "Lime / Mint", swatch: "#10b981" },
];

interface ThemeContextType {
  theme: AppTheme;
  setTheme: (theme: AppTheme, event?: React.MouseEvent<HTMLElement>) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith("/dashboard") ?? false;
  const [theme, setThemeState] = useState<AppTheme>("warm");

  useEffect(() => {
    const saved = localStorage.getItem("markwise_theme") as AppTheme | null;
    const resolved: AppTheme = saved && APP_THEMES.some((t) => t.id === saved) ? saved : "warm";
    setThemeState(resolved);
    document.documentElement.setAttribute("data-theme", isDashboard ? resolved : "warm");
  }, [isDashboard]);

  const applyTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("markwise_theme", next);
      document.documentElement.setAttribute("data-theme", next);
    }
  }, []);

  const setTheme = useCallback(
    async (next: AppTheme, event?: React.MouseEvent<HTMLElement>) => {
      if (typeof document === "undefined") {
        applyTheme(next);
        return;
      }
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      const target = event?.currentTarget;
      if (!target || typeof doc.startViewTransition !== "function") {
        applyTheme(next);
        return;
      }

      const { top, left, width, height } = target.getBoundingClientRect();
      const x = left + width / 2;
      const y = top + height / 2;
      const maxRadius = Math.hypot(
        Math.max(left, window.innerWidth - left),
        Math.max(top, window.innerHeight - top)
      );

      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          applyTheme(next);
        });
      });

      await transition.ready;

      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 450,
          easing: "ease-in-out",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    },
    [applyTheme]
  );

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
