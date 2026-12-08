"use client";

import * as React from "react";
import Link from "next/link";
import Ferrofluid from "./Ferrofluid";
import { useAuth } from "@/lib/context/AuthContext";

const TYPING_PHRASES = [
  "cohorts & live grading.",
  "every IGCSE & IAL class.",
  "analytics & mistake banks.",
  "students & parents too.",
];

export function HeroSection() {
  const { isAuthenticated } = useAuth();

  // Typewriter state
  const [phraseIndex, setPhraseIndex] = React.useState(0);
  const [displayedText, setDisplayedText] = React.useState(TYPING_PHRASES[0]);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    const currentPhrase = TYPING_PHRASES[phraseIndex];

    if (!isDeleting && displayedText === currentPhrase) {
      const pause = setTimeout(() => setIsDeleting(true), 2200);
      return () => clearTimeout(pause);
    }

    if (isDeleting && displayedText === "") {
      const next = setTimeout(() => {
        setIsDeleting(false);
        setPhraseIndex((prev) => (prev + 1) % TYPING_PHRASES.length);
      }, 280);
      return () => clearTimeout(next);
    }

    const speed = isDeleting ? 35 : 55;
    const timer = setTimeout(() => {
      setDisplayedText((prev) =>
        isDeleting
          ? currentPhrase.slice(0, prev.length - 1)
          : currentPhrase.slice(0, prev.length + 1)
      );
    }, speed);

    return () => clearTimeout(timer);
  }, [displayedText, isDeleting, phraseIndex]);

  return (
    <section className="relative w-full min-h-screen bg-[#120d16] text-white flex items-end overflow-hidden">
      {/* Full-bleed Interactive Ferrofluid Background (DPR capped at 1.5 for 60fps performance) */}
      <div className="absolute inset-0 z-0">
        <Ferrofluid
          colors={["#ffffff", "#ff8c12", "#ffffff"]}
          spikeHeight={1}
          sharpness={2.5}
          tilt={48}
          mouseInteraction
          clickPulse
          brightness={1}
          scale={1.6}
          turbulence={1}
          fluidity={0.5}
          speed={0.5}
          magnetism={1}
          variation={0}
          flowDirection="down"
          mouseStrength={1}
          mouseRadius={0.22}
          intro
          lightMode={false}
          transparent={false}
          color="#120d16"
          dpr={1.5}
        />
      </div>

      {/* Readability gradient — fades hero down to transparent at the very bottom so the seam div can melt into the light canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-[#120d16]/70 via-transparent to-[#120d16]"
      />

      {/* Foreground Content (Bottom-Left) */}
      <div className="relative z-20 max-w-[1600px] w-full mx-auto px-5 sm:px-8 lg:px-14 pt-32 pb-14 sm:pb-20 xl:pb-24 pointer-events-none">
        <div className="max-w-4xl xl:max-w-5xl space-y-6 xl:space-y-8 pointer-events-auto">
          <h1 className="text-4xl sm:text-6xl lg:text-[74px] xl:text-[86px] 2xl:text-[96px] font-black tracking-tight text-white leading-[0.98]">
            One platform for
            <br />
            <span className="inline-block min-h-[1.02em] text-white/95 sm:whitespace-nowrap">
              {displayedText}
              <span
                aria-hidden="true"
                className="inline-block w-[4px] sm:w-[6px] h-[0.82em] bg-primary ml-1.5 align-baseline animate-pulse rounded-xs"
              />
            </span>
          </h1>

          <p className="text-base sm:text-xl xl:text-2xl text-white/75 leading-relaxed max-w-2xl xl:max-w-3xl">
            Run your entire IGCSE &amp; A-Level classroom in one place. Grade handwritten scripts
            against official mark schemes, stamp annotated PDFs, track mistake banks, and share
            live reports with students and parents.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            {isAuthenticated ? (
              <>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2.5 h-12 px-7 rounded-full bg-white hover:bg-white/90 text-[#120d16] text-sm font-bold transition-all shadow-lg active:scale-95"
                >
                  <span>Go to Dashboard</span>
                  <svg className="w-4 h-4 text-[#ff8c12]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M7 17L17 7M17 7H8M17 7v9" />
                  </svg>
                </Link>

                <Link
                  href="/dashboard/reports"
                  className="inline-flex items-center gap-2 h-12 px-7 rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/15 text-white text-sm font-bold transition-all"
                >
                  <span>My Reports</span>
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2.5 h-12 px-7 rounded-full bg-white hover:bg-white/90 text-[#120d16] text-sm font-bold transition-all shadow-lg active:scale-95"
                >
                  <span>Get Started</span>
                  <svg className="w-4 h-4 text-[#ff8c12]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>

                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 h-12 px-7 rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/15 text-white text-sm font-bold transition-all"
                >
                  <span>Sign In</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
