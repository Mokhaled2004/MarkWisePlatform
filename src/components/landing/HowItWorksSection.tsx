"use client";

import { motion } from "framer-motion";

const STEPS = [
  {
    number: "01",
    title: "Upload paper & mark scheme",
    body: "Create an assignment, attach the exam paper, the official mark scheme, and your syllabus chapters. Students get a simple join code.",
  },
  {
    number: "02",
    title: "Scripts get graded",
    body: "Scanned or photographed handwritten scripts are read, matched mark-by-mark against the scheme, and queued for your review.",
  },
  {
    number: "03",
    title: "Review & stamp",
    body: "Check the grading agent's work, then stamp annotated PDFs — ticks, method marks and comments exactly on the student's working.",
  },
  {
    number: "04",
    title: "Share & watch them climb",
    body: "Reports go live to students and parents, mistakes land in the bank, points update the leaderboard, and trends surface on your dashboard.",
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="relative w-full bg-secondary text-white scroll-mt-20 overflow-hidden"
    >
      <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">

        {/* two-column split: heading pinned left, timeline scrolls right */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 lg:gap-24 py-20 sm:py-28">

          {/* left — sticky heading */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="lg:sticky lg:top-28 lg:self-start flex flex-col gap-6"
          >
            <h2 className="text-4xl sm:text-5xl lg:text-[56px] font-black tracking-tight leading-[1.04]">
              From paper pile
              <br />to parent report
              <br />
              <span className="text-primary">in four steps.</span>
            </h2>
            <p className="text-base sm:text-lg text-white/55 leading-relaxed max-w-sm">
              No new habits for your students, no training week for you. The flow follows
              exactly how a classroom already works.
            </p>

            {/* step counter pill */}
            <div className="flex items-center gap-2 mt-2">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={`h-1 rounded-full transition-all ${
                    i === 0 ? "w-6 bg-primary" : "w-3 bg-white/20"
                  }`}
                />
              ))}
            </div>
          </motion.div>

          {/* right — vertical timeline */}
          <div className="relative flex flex-col">
            {/* the continuous line */}
            <div className="absolute left-[19px] top-2 bottom-2 w-px bg-white/10" />

            {STEPS.map((step, i) => (
              <motion.div
                key={step.number}
                initial={{ opacity: 0, x: 24 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.5, delay: i * 0.1, ease: "easeOut" }}
                className={`relative flex gap-6 sm:gap-8 ${
                  i < STEPS.length - 1 ? "pb-12 sm:pb-14" : ""
                }`}
              >
                {/* dot on the line */}
                <div className="relative shrink-0 flex flex-col items-center">
                  <span className="w-10 h-10 rounded-full bg-secondary border-2 border-primary flex items-center justify-center z-10">
                    <span className="text-[11px] font-black text-primary tabular-nums">
                      {step.number}
                    </span>
                  </span>
                </div>

                {/* content */}
                <div className="flex flex-col gap-2 pb-1 pt-1.5">
                  <h3 className="text-xl sm:text-2xl font-black text-white leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm sm:text-base text-white/55 leading-relaxed max-w-md">
                    {step.body}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>

        </div>
      </div>
    </section>
  );
}
