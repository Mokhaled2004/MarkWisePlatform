"use client";

import React from "react";
import { CHART_COLORS as C } from "@/components/charts/EChart";

export const TYPE_LABELS: Record<string, string> = {
  pastpaper: "Past Paper",
  classified: "Classified HW",
  exam: "Mock Exam",
  quiz: "Quiz",
};

export const TYPE_ORDER = ["pastpaper", "exam", "quiz", "classified"];

export type StatusFilter = "ALL" | "REPEATED" | "MONITORED" | "CONQUERED";
export type SortBy = "recent" | "lost" | "repeated";

export interface TaskItem {
  id: string;
  title: string;
  type: string;
  count: number;
}

export interface Suggestion {
  kind: "student" | "category" | "unit" | "task" | "text";
  label: string;
  sub?: string;
  value: string;
}

export const KIND_LABEL: Record<Suggestion["kind"], string> = {
  student: "Student",
  category: "Mistake Type",
  unit: "Syllabus Unit",
  task: "Task",
  text: "Search",
};

export const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function Highlight({ text, q }: { text: string; q: string }) {
  const needle = q.trim();
  if (!needle) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-primary/20 text-foreground rounded px-0.5">
        {text.slice(idx, idx + needle.length)}
      </mark>
      {text.slice(idx + needle.length)}
    </>
  );
}

export const TOOLTIP_BASE = {
  backgroundColor: C.plum,
  borderWidth: 0,
  padding: [10, 14] as [number, number],
  textStyle: { color: "#fff", fontSize: 12 },
};
