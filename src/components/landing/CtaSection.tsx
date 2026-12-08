"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/context/AuthContext";

export function CtaSection() {
  const { isAuthenticated } = useAuth();

  return (
    <section className="w-full bg-background py-20 sm:py-28">
      <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center border-t border-border pt-16 sm:pt-20"
        >
          {/* left — the statement */}
          <div className="flex flex-col gap-6">
            <h2 className="text-4xl sm:text-5xl lg:text-[56px] font-black tracking-tight text-foreground leading-[1.04]">
              Mark smarter.
              <br />
              <span className="text-primary">Watch every</span>
              <br />
              <span className="text-primary">score climb.</span>
            </h2>
            <p className="text-base sm:text-lg text-muted leading-relaxed max-w-sm">
              Set up your first cohort in minutes. Your students&apos; next graded paper
              is closer than you think.
            </p>
          </div>

          {/* right — actions + three trust lines */}
          <div className="flex flex-col gap-8">
            <div className="flex flex-wrap gap-3">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2.5 h-12 px-8 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-sm font-bold transition-all shadow-md active:scale-95"
                >
                  Go to Dashboard
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M7 17L17 7M17 7H8M17 7v9" />
                  </svg>
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2.5 h-12 px-8 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-sm font-bold transition-all shadow-md active:scale-95"
                >
                  Get Started Free
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              )}
              <a
                href="#pricing"
                className="inline-flex items-center h-12 px-8 rounded-full border border-border text-foreground text-sm font-bold hover:border-foreground/30 transition-colors"
              >
                View Pricing
              </a>
            </div>

            {/* trust lines — no icons, just hairline-separated text */}
            <div className="flex flex-col divide-y divide-border">
              {[
                "No credit card required to start",
                "Works with IGCSE & all IAL subjects",
                "Students and parents included, free",
              ].map((line) => (
                <p key={line} className="py-3 text-sm font-semibold text-muted">
                  {line}
                </p>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
