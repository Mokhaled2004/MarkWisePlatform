"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useRef, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";
import { useTheme, APP_THEMES } from "@/lib/context/ThemeContext";
import { useCohort } from "@/lib/context/CohortContext";

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  href: string;
  count?: number; // Notification counter badge
  badge?: string;
  icon: React.ReactNode;
}

// EXACT 8 TEACHER ITEMS
const TEACHER_NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    id: "grading-queue",
    label: "Grading Queue",
    href: "/dashboard/grading",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
  },
  {
    id: "cohorts",
    label: "Cohorts",
    href: "/dashboard/cohorts",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
  },
  {
    id: "students",
    label: "Students",
    href: "/dashboard/students",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
  },
  {
    id: "exams",
    label: "Exams & Quizzes",
    href: "/dashboard/exams",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
  },
  {
    id: "classified",
    label: "Classified & Pastpapers",
    href: "/dashboard/classified",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
  },
  {
    id: "syllabus",
    label: "Syllabus & Units",
    href: "/dashboard/syllabus",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    id: "recordings",
    label: "Sessions & Recordings",
    href: "/dashboard/recordings",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "calendar",
    label: "Calendar",
    href: "/dashboard/calendar",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "attendance",
    label: "Attendance",
    href: "/dashboard/attendance",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    id: "announcements",
    label: "Announcements",
    href: "/dashboard/announcements",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
  },
  {
    id: "leaderboard",
    label: "Leaderboard",
    href: "/dashboard/leaderboard",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 21h8m-4-4v4m-5-9a5 5 0 0010 0V5H7v7zm10-5h2a2 2 0 012 2v1a3 3 0 01-3 3h-1M7 7H5a2 2 0 00-2 2v1a3 3 0 003 3h1" />
      </svg>
    ),
  },
  {
    id: "reports",
    label: "Reports",
    href: "/dashboard/reports",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: "mistake-bank",
    label: "Mistake Bank",
    href: "/dashboard/mistakes",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
  {
    id: "stamper-studio",
    label: "Stamper Studio",
    href: "/dashboard/stamper",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5 20h14M6 16h12a1 1 0 001-1v-1.5a2.5 2.5 0 00-2.5-2.5H14V8.5a2.5 2.5 0 10-4 0V11H7.5A2.5 2.5 0 005 13.5V15a1 1 0 001 1z" />
      </svg>
    ),
  },
  {
    id: "usage",
    label: "Usage",
    href: "/dashboard/usage",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
      </svg>
    ),
  },
];

// STUDENT NAV ITEMS
const STUDENT_NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    id: "cohorts",
    label: "My Cohorts",
    href: "/dashboard/cohorts",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
  },
  {
    id: "exams",
    label: "My Exams & Quizzes",
    href: "/dashboard/exams",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
  },
  {
    id: "classified",
    label: "Classified & Pastpapers",
    href: "/dashboard/classified",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
  },
  {
    id: "syllabus",
    label: "Syllabus & Units",
    href: "/dashboard/syllabus",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    id: "recordings",
    label: "Sessions & Recordings",
    href: "/dashboard/recordings",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "calendar",
    label: "Calendar",
    href: "/dashboard/calendar",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "attendance",
    label: "My Attendance",
    href: "/dashboard/attendance",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    id: "announcements",
    label: "Announcements",
    href: "/dashboard/announcements",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
  },
  {
    id: "leaderboard",
    label: "Leaderboard",
    href: "/dashboard/leaderboard",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 21h8m-4-4v4m-5-9a5 5 0 0010 0V5H7v7zm10-5h2a2 2 0 012 2v1a3 3 0 01-3 3h-1M7 7H5a2 2 0 00-2 2v1a3 3 0 003 3h1" />
      </svg>
    ),
  },
  {
    id: "reports",
    label: "My Reports",
    href: "/dashboard/reports",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: "mistake-bank",
    label: "My Mistake Bank",
    href: "/dashboard/mistakes",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
];

// PARENT NAV ITEMS
const PARENT_NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Parent Dashboard",
    href: "/dashboard",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    id: "reports",
    label: "Child's Reports",
    href: "/dashboard/reports",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: "attendance",
    label: "Child's Attendance",
    href: "/dashboard/attendance",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    id: "calendar",
    label: "Calendar",
    href: "/dashboard/calendar",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "announcements",
    label: "Announcements",
    href: "/dashboard/announcements",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
  },
  {
    id: "mistake-bank",
    label: "Mistake Bank",
    href: "/dashboard/mistakes",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
];

export function DashboardSidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { user, isTeacher, role, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { activeCohortId } = useCohort();
  const [mounted, setMounted] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredTop, setHoveredTop] = useState<number>(0);
  const [attentionCounts, setAttentionCounts] = useState<Record<string, number>>({});
  const navScrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateNavScrollIndicators = useCallback(() => {
    const el = navScrollRef.current;
    if (!el) return;
    setCanScrollUp(el.scrollTop > 4);
    setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);

  useEffect(() => {
    const el = navScrollRef.current;
    if (!el) return;
    updateNavScrollIndicators();
    const ro = new ResizeObserver(updateNavScrollIndicators);
    ro.observe(el);
    window.addEventListener("resize", updateNavScrollIndicators);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateNavScrollIndicators);
    };
  }, [updateNavScrollIndicators, mounted]);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchCounts = useCallback(async () => {
    if (!isTeacher) return;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (activeCohortId) params.set("cohort_id", activeCohortId);

      const res = await fetch(`/api/sidebar/counts?${params.toString()}`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data.counts) {
        setAttentionCounts(data.counts);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [activeCohortId, isTeacher, role]);

  useEffect(() => {
    fetchCounts();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchCounts();
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === "visible") fetchCounts();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchCounts, pathname]);

  // User avatar hover flyout menu with 2-second leave delay
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleMouseEnterUser = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setUserMenuOpen(true);
  };

  const handleMouseLeaveUser = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = setTimeout(() => {
      setUserMenuOpen(false);
    }, 2000); // Closes 2 seconds after mouse moves away
  };

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  // Wait until mounted so SSR and initial client hydration match even when auth loads from localStorage
  const navItems = !mounted || isTeacher
    ? TEACHER_NAV_ITEMS
    : role === "parent"
    ? PARENT_NAV_ITEMS
    : STUDENT_NAV_ITEMS;

  const displayName =
    (mounted && user?.full_name) ||
    (!mounted || isTeacher ? "Teacher" : role === "parent" ? "Parent" : "Student");
  const roleLabel =
    !mounted || isTeacher ? "Teacher" : role === "parent" ? "Parent" : "Student";
  const initial =
    displayName.charAt(0).toUpperCase() ||
    (!mounted || isTeacher ? "T" : role === "parent" ? "P" : "S");

  const hoveredItem = hoveredId ? navItems.find((i) => i.id === hoveredId) : null;

  const dockContent = (
    <div className="relative flex flex-col justify-between items-center h-full py-4 px-2 gap-2">
      
      {/* Top: Brand Logo + Scrollable Nav */}
      <div className="flex flex-col items-center w-full flex-1 min-h-0 gap-3">
        <Link
          href="/"
          className="relative h-10 w-10 flex items-center justify-center rounded-2xl hover:bg-background transition-all shrink-0"
          title="Back to Home"
        >
          <Image
            src="/logo.png"
            alt="MarkWise"
            width={32}
            height={32}
            style={{ width: "auto", height: "auto" }}
            className="object-contain"
            priority
          />
        </Link>

        {/* Subtle Divider */}
        <div className="w-8 h-[1px] bg-border shrink-0" />

        {/* Scroll Up Arrow (only shown when scrolled down) */}
        {canScrollUp && (
          <button
            type="button"
            onClick={() => navScrollRef.current?.scrollBy({ top: -140, behavior: "smooth" })}
            title="More tabs above"
            aria-label="Scroll navigation up"
            className="w-8 h-5 rounded-full bg-background border border-border text-muted hover:text-foreground flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M5 15l7-7 7 7" />
            </svg>
          </button>
        )}

        {/* Role-Specific Navigation Items (Scrollable on laptop screens) */}
        <div
          ref={navScrollRef}
          onScroll={updateNavScrollIndicators}
          className="flex-1 min-h-0 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-2 py-1"
        >
          {navItems.map((item) => {
            // Precise active route checking
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const liveCount = mounted ? (attentionCounts[item.id] ?? item.count) : undefined;

            return (
              <div
                key={item.id}
                className="relative flex items-center justify-center shrink-0"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const asideRect = e.currentTarget.closest("aside")?.getBoundingClientRect();
                  setHoveredTop(asideRect ? rect.top - asideRect.top + rect.height / 2 : 0);
                  setHoveredId(item.id);
                }}
                onMouseLeave={() => setHoveredId(null)}
              >
                <Link
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
                    isActive
                      ? "bg-secondary text-white shadow-md shadow-secondary/20"
                      : "text-muted hover:text-foreground hover:bg-background"
                  }`}
                  aria-label={item.label}
                >
                  {item.icon}

                  {/* Notification Counter Badge (Amber Flare Glow) */}
                  {liveCount !== undefined && liveCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-primary text-white text-[9px] font-extrabold flex items-center justify-center shadow-[0_2px_8px_rgba(255,140,18,0.5)] ring-2 ring-surface">
                      {liveCount > 99 ? "99+" : liveCount}
                    </span>
                  )}
                </Link>
              </div>
            );
          })}
        </div>

        {/* Scroll Down Arrow Indicator (when more tabs exist below) */}
        {canScrollDown && (
          <button
            type="button"
            onClick={() => navScrollRef.current?.scrollBy({ top: 140, behavior: "smooth" })}
            title="More tabs below"
            aria-label="Scroll navigation down"
            className="w-8 h-5 rounded-full bg-primary-light border border-primary/30 text-primary hover:bg-primary hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        )}
      </div>

      {/* Floating Tooltip Pill (rendered outside scroll container so it is never clipped) */}
      <AnimatePresence>
        {hoveredItem && (
          <motion.div
            key={hoveredItem.id}
            initial={{ opacity: 0, x: -6, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -6, scale: 0.95 }}
            transition={{ duration: 0.14 }}
            style={{ top: hoveredTop }}
            className="hidden md:flex items-center gap-2 pointer-events-none absolute left-[calc(100%+12px)] -translate-y-1/2 z-50 px-3 py-1.5 rounded-xl bg-secondary text-white text-xs font-bold whitespace-nowrap shadow-lg"
          >
            <span>{hoveredItem.label}</span>
            {mounted && (attentionCounts[hoveredItem.id] ?? hoveredItem.count ?? 0) > 0 && (
              <span className="px-1.5 py-0.2 rounded-md text-[10px] font-extrabold bg-primary text-white">
                {attentionCounts[hoveredItem.id] ?? hoveredItem.count}{" "}
                {hoveredItem.id === "classified"
                  ? "unmapped"
                  : hoveredItem.id === "reports"
                  ? "to review"
                  : "pending"}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom: User Avatar with Hover/Flyout Menu */}
      <div
        className="relative flex flex-col items-center w-full pt-3 border-t border-border"
        onMouseEnter={handleMouseEnterUser}
        onMouseLeave={handleMouseLeaveUser}
      >
        {/* User Initial / Avatar Circle */}
        <button
          type="button"
          onClick={() => setUserMenuOpen((prev) => !prev)}
          className="relative w-9 h-9 rounded-2xl bg-secondary text-white text-xs font-bold flex items-center justify-center shadow-xs cursor-pointer group hover:ring-2 hover:ring-secondary/30 transition-all overflow-hidden"
          title={`${displayName} (${roleLabel})`}
          aria-label="User account menu"
        >
          {mounted && user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={displayName}
              className="w-full h-full object-cover"
            />
          ) : (
            initial
          )}
        </button>

        {/* Hover / Click Flyout Menu */}
        <AnimatePresence>
          {userMenuOpen && (
            <motion.div
              initial={{ opacity: 0, x: 10, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 8, scale: 0.95 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              onMouseEnter={handleMouseEnterUser}
              onMouseLeave={handleMouseLeaveUser}
              className="absolute left-full ml-3 bottom-0 w-48 rounded-2xl bg-surface/98 backdrop-blur-md border border-border shadow-2xl p-2 z-50 space-y-1 text-left"
            >
              {/* Profile summary header */}
              <div className="px-3 py-2 border-b border-border/80 mb-1">
                <p className="text-xs font-black text-foreground truncate leading-tight">
                  {displayName}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-success" />
                  <p className="text-[10px] text-muted font-semibold tracking-wide uppercase">
                    {roleLabel}
                  </p>
                </div>
              </div>

              {/* Theme Switcher */}
              <div className="px-3 py-2 border-b border-border/60 mb-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-2">
                  Theme
                </p>
                <div className="flex items-center gap-1.5">
                  {APP_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={(e) => setTheme(t.id, e)}
                      title={t.label}
                      className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                        theme === t.id
                          ? "border-foreground scale-110"
                          : "border-border hover:scale-105"
                      }`}
                      style={{ backgroundColor: t.swatch }}
                    />
                  ))}
                </div>
              </div>

              {/* Settings Action Link */}
              <Link
                href="/dashboard/settings"
                onClick={() => {
                  setUserMenuOpen(false);
                  onCloseMobile?.();
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-foreground hover:bg-surface-hover hover:text-primary transition-colors cursor-pointer group"
              >
                <svg className="w-4 h-4 text-muted group-hover:text-primary transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>Settings</span>
              </Link>

              {/* Logout Action Button */}
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer group"
              >
                <svg className="w-4 h-4 text-rose-500 group-hover:translate-x-0.5 transition-transform shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span>Sign out</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );

  return (
    <>
      {/* Desktop Slim Floating Dock */}
      <aside className="hidden md:flex flex-col w-[68px] shrink-0 h-[calc(100vh-2rem)] sticky top-4 ml-4 my-4 rounded-3xl bg-surface border border-border shadow-xs z-40">
        {dockContent}
      </aside>

      {/* Mobile Animated Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="fixed top-0 left-0 h-full w-[76px] bg-surface shadow-2xl z-50"
            >
              {dockContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
