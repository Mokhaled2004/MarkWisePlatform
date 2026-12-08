"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { SectionHeading } from "./SectionHeading";

const PLANS = [
  {
    name: "Solo",
    price: "Free",
    cadence: "",
    blurb: "Try the full grading flow with one cohort.",
    features: [
      "1 cohort, up to 20 students",
      "AI mark-scheme grading",
      "Stamped annotated PDFs",
      "Mistake bank basics",
    ],
    cta: "Start free",
    href: "/login",
    featured: false,
  },
  {
    name: "Teacher",
    price: "$19",
    cadence: "/ month",
    blurb: "For the teacher running a full timetable.",
    features: [
      "Unlimited cohorts & students",
      "Parent links & live reports",
      "Leaderboard & point rules",
      "Attendance & session tracking",
      "Priority grading queue",
    ],
    cta: "Get Teacher",
    href: "/login",
    featured: true,
  },
  {
    name: "Institution",
    price: "Custom",
    cadence: "",
    blurb: "For schools, departments and tutoring centers.",
    features: [
      "Everything in Teacher",
      "Multi-teacher administration",
      "School-wide analytics",
      "SSO & onboarding support",
    ],
    cta: "Talk to us",
    href: "mailto:schools@markwise.app",
    featured: false,
  },
];

const check = (className: string) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
  </svg>
);

export function PricingSection() {
  return (
    <section
      id="pricing"
      className="relative w-full bg-background py-20 sm:py-28 scroll-mt-20 overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[320px] rounded-full bg-primary/5 blur-3xl"
      />

      <div className="relative max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">
        <SectionHeading
          pill=""
          title="Simple plans that scale with your class."
          description="Start free, upgrade when the marking pile gets serious. No per-paper surprises."
        />

        <div className="mt-14 sm:mt-16 grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 max-w-6xl mx-auto items-stretch">
          {PLANS.map((plan, i) => (
            <motion.div
              key={plan.name}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.1, ease: "easeOut" }}
              className={`relative flex flex-col rounded-3xl p-7 sm:p-8 transition-all duration-300 ${
                plan.featured
                  ? "bg-secondary text-white border border-primary/40 shadow-2xl shadow-secondary/25 md:-my-3 md:py-11"
                  : "bg-surface border border-border shadow-xs hover:shadow-md"
              }`}
            >
              {plan.featured ? (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-primary text-white text-[10px] font-bold uppercase tracking-wider shadow-md whitespace-nowrap">
                  Most popular
                </span>
              ) : null}

              <div className="space-y-1.5">
                <h3
                  className={`text-sm font-bold uppercase tracking-wider ${
                    plan.featured ? "text-primary" : "text-muted"
                  }`}
                >
                  {plan.name}
                </h3>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`text-4xl sm:text-5xl font-black tracking-tight ${
                      plan.featured ? "text-white" : "text-foreground"
                    }`}
                  >
                    {plan.price}
                  </span>
                  {plan.cadence ? (
                    <span
                      className={`text-sm font-semibold ${
                        plan.featured ? "text-white/60" : "text-muted"
                      }`}
                    >
                      {plan.cadence}
                    </span>
                  ) : null}
                </div>
                <p
                  className={`text-sm leading-relaxed ${
                    plan.featured ? "text-white/70" : "text-muted"
                  }`}
                >
                  {plan.blurb}
                </p>
              </div>

              <ul className="mt-6 space-y-3 flex-1">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    {check(
                      `w-4.5 h-4.5 shrink-0 mt-0.5 ${
                        plan.featured ? "text-primary" : "text-success"
                      }`
                    )}
                    <span
                      className={`text-sm leading-snug ${
                        plan.featured ? "text-white/85" : "text-foreground/85"
                      }`}
                    >
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>

              <Link
                href={plan.href}
                className={`mt-8 inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-full text-xs font-bold transition-all active:scale-95 ${
                  plan.featured
                    ? "bg-primary hover:bg-primary-hover text-white shadow-lg shadow-primary/30"
                    : "bg-secondary hover:bg-[#1a1020] text-white shadow-md"
                }`}
              >
                {plan.cta}
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
