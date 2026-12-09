"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#pricing", label: "Pricing" },
];

export default function Navbar({ transparentOverHero = false }: { transparentOverHero?: boolean }) {
  const { user, logout, isTeacher, role } = useAuth();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Switch to a solid surface once the user scrolls past the dark hero
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    // Close dropdown on click outside
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Prevent background scrolling when mobile drawer is open
  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileDrawerOpen]);

  const handleLogout = () => {
    setUserDropdownOpen(false);
    setMobileDrawerOpen(false);
    logout();
  };

  const overDark = transparentOverHero && !scrolled;

  const displayName = user ? (user.full_name || "User") : "";
  const initial = displayName.charAt(0).toUpperCase() || "M";

  return (
    <>
      <nav
        className={`z-40 w-full fixed top-0 left-0 right-0 transition-all duration-300 ${
          transparentOverHero && !scrolled
            ? "bg-gradient-to-b from-[#120d16]/75 to-transparent"
            : "bg-background/90 backdrop-blur-md border-b border-border/70 shadow-xs"
        }`}
      >
        <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">
          <div className="flex items-center justify-between h-20">

            {/* Logo & Brand: Transparent image + MarkWise */}
            <Link href="/" className="flex items-center gap-3 group">
              <div className="relative h-10 w-10 flex items-center justify-center">
                <Image
                  src="/logo.png"
                  alt="MarkWise Logo"
                  width={42}
                  height={42}
                  style={{ width: "auto", height: "auto" }}
                  className={`object-contain ${overDark ? "invert brightness-200" : ""}`}
                  priority
                />
              </div>
              <span
                className={`font-extrabold text-2xl tracking-tight font-title ${
                  overDark ? "text-white" : "text-foreground"
                }`}
              >
                MarkWise
              </span>
            </Link>

            {/* Desktop Navigation Links */}
            <div className="hidden md:flex items-center gap-8">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-sm font-semibold transition-colors ${
                    overDark
                      ? "text-white/75 hover:text-white"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            {/* Desktop Action (Logged in dropdown vs Get Started) */}
            <div className="hidden md:flex items-center gap-4">
              {user ? (
                /* User Profile Dropdown Pill */
                <div
                  ref={dropdownRef}
                  className="relative"
                  onMouseEnter={() => setUserDropdownOpen(true)}
                  onMouseLeave={() => setUserDropdownOpen(false)}
                >
                  <button
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-surface hover:bg-surface-hover border border-border transition-all shadow-xs group cursor-pointer"
                    aria-expanded={userDropdownOpen}
                  >
                    <div className="w-7 h-7 rounded-full bg-secondary text-white text-xs font-bold flex items-center justify-center shadow-xs">
                      {initial}
                    </div>
                    <span className="text-sm font-bold text-foreground">
                      Hi, {displayName}
                    </span>
                    <motion.svg
                      animate={{ rotate: userDropdownOpen ? 180 : 0 }}
                      transition={{ duration: 0.2 }}
                      className="w-4 h-4 text-muted"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </motion.svg>
                  </button>

                  {/* Framer Animated User Dropdown */}
                  <AnimatePresence>
                    {userDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -6 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="absolute right-0 top-full pt-2 w-56 z-50 origin-top-right"
                      >
                        <div className="bg-surface border border-border rounded-2xl p-2 shadow-xl shadow-black/5 space-y-1">
                          
                          {/* User Summary Header */}
                          <div className="px-3 py-2 border-b border-border/60">
                            <p className="text-xs font-bold text-foreground truncate">
                              {displayName}
                            </p>
                            <p className="text-[11px] text-muted truncate">
                              {user.email}
                            </p>
                          </div>

                          {/* My Profile Action */}
                          <Link
                            href="/dashboard/settings"
                            onClick={() => setUserDropdownOpen(false)}
                            className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-bold text-foreground hover:bg-background transition-colors cursor-pointer"
                          >
                            <svg className="w-4 h-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            <span>My Profile</span>
                          </Link>

                          {/* Logout Action */}
                          <button
                            onClick={handleLogout}
                            className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-bold text-[#ef4444] hover:bg-[#fef2f2] transition-colors cursor-pointer"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                            </svg>
                            <span>Logout</span>
                          </button>

                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <Link
                  href="/login"
                  className="px-6 py-2.5 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-bold transition-all shadow-md active:scale-95 inline-block"
                >
                  Get Started
                </Link>
              )}
            </div>

            {/* Mobile Hamburger Button */}
            <div className="md:hidden flex items-center">
              <button
                onClick={() => setMobileDrawerOpen(true)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  overDark
                    ? "text-white hover:bg-white/10"
                    : "text-foreground hover:bg-surface"
                }`}
                aria-label="Open Navigation Menu"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>

          </div>
        </div>
      </nav>

      {/* ========================================================
          FRAMER MOTION ANIMATED SIDE DRAWER
          ======================================================== */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            
            {/* Backdrop Blur Overlay with Smooth Fade */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            />

            {/* Sliding Drawer with Smooth Spring Physics */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{
                type: "spring",
                damping: 30,
                stiffness: 300,
                mass: 0.8,
              }}
              className="fixed top-0 right-0 h-full w-[290px] sm:w-[320px] bg-surface p-6 shadow-2xl flex flex-col justify-between z-50"
            >
              
              {/* Drawer Top: Logo & Close Button */}
              <div className="space-y-6">
                <div className="flex items-center justify-between pb-4 border-b border-border">
                  <div className="flex items-center gap-2.5">
                    <Image
                      src="/logo.png"
                      alt="MarkWise"
                      width={32}
                      height={32}
                      style={{ width: "auto", height: "auto" }}
                      className="object-contain"
                    />
                    <span className="font-extrabold text-xl font-title text-foreground">
                      MarkWise
                    </span>
                  </div>
                  <button
                    onClick={() => setMobileDrawerOpen(false)}
                    className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-background transition-colors cursor-pointer"
                    aria-label="Close Drawer"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Navigation Links with Staggered Fade */}
                <motion.div
                  initial="hidden"
                  animate="visible"
                  variants={{
                    hidden: { opacity: 0 },
                    visible: {
                      opacity: 1,
                      transition: { staggerChildren: 0.05, delayChildren: 0.1 },
                    },
                  }}
                  className="flex flex-col space-y-1"
                >
                  {NAV_LINKS.map((link) => (
                    <motion.div
                      key={link.href}
                      variants={{
                        hidden: { opacity: 0, x: 15 },
                        visible: { opacity: 1, x: 0 },
                      }}
                    >
                      <Link
                        href={link.href}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="block px-3.5 py-2.5 rounded-xl text-sm font-bold text-foreground hover:bg-background transition-colors"
                      >
                        {link.label}
                      </Link>
                    </motion.div>
                  ))}
                </motion.div>
              </div>

              {/* Drawer Bottom: User Actions */}
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.25 }}
                className="pt-6 border-t border-border"
              >
                {user ? (
                  <div className="space-y-3">
                    {/* User Profile Card */}
                    <div className="p-3 rounded-2xl bg-background border border-border flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-secondary text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs">
                        {initial}
                      </div>
                      <div className="overflow-hidden">
                        <p className="text-xs font-bold text-foreground truncate">
                          {displayName}
                        </p>
                        <p className="text-[10px] text-muted truncate">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    {/* My Profile */}
                    <Link
                      href="/dashboard/settings"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-surface border border-border text-xs font-bold text-foreground hover:bg-background transition-colors"
                    >
                      <svg className="w-4 h-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      <span>My Profile</span>
                    </Link>

                    {/* Logout */}
                    <button
                      onClick={handleLogout}
                      className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#fef2f2] text-xs font-bold text-[#ef4444] transition-colors cursor-pointer"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>Logout</span>
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="w-full text-center block py-3 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-bold shadow-md active:scale-95 transition-all"
                  >
                    Get Started
                  </Link>
                )}
              </motion.div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
