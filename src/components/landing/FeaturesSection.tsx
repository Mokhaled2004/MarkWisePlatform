"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";

/* ------------------------------------------------------------------
   Feature rows data
   ------------------------------------------------------------------ */
const FEATURES = [
  {
    index: "01",
    title: "Graded against\nthe mark scheme",
    body: "Every method mark, accuracy mark and follow-through — applied exactly the way an examiner would. Handwritten working is read line by line, not just the final answer.",
    tag: "AI Grading",
    stat: { value: "M1 A1 B1", label: "mark types recognized" },
  },
  {
    index: "02",
    title: "Annotated PDFs\nstamped & returned",
    body: "Ticks, crosses and method-mark stamps land directly on each student's handwriting. One click to send, nothing to print.",
    tag: "Stamper",
    stat: { value: "< 60s", label: "from grade to stamped PDF" },
  },
  {
    index: "03",
    title: "Every lost mark\nremembered",
    body: "Errors are caught, categorized, and stored in a personal mistake bank. Students revise what actually cost them marks — not a generic topic list.",
    tag: "Mistake Bank",
    stat: { value: "100%", label: "of dropped marks tracked" },
  },
  {
    index: "04",
    title: "Parents see\neverything, live",
    body: "Score trends, mistake summaries and attendance — all readable by parents with a link. No report-day surprises, no extra work for the teacher.",
    tag: "Parent Reports",
    stat: { value: "0 extra", label: "steps to share with parents" },
  },
  {
    index: "05",
    title: "Improvement\ngamified fairly",
    body: "Transparent point rules that reward effort and progress, not just raw scores. The leaderboard updates the moment a paper grades.",
    tag: "Leaderboard",
    stat: { value: "Live", label: "rankings after every paper" },
  },
  {
    index: "06",
    title: "Classes, rosters\nand attendance",
    body: "Create a cohort, add students with one import, track per-session attendance, and see patterns before they become problems.",
    tag: "Cohorts",
    stat: { value: "∞", label: "cohorts & students" },
  },
];

/* ------------------------------------------------------------------
   Parallax number — the giant index floats as you scroll past
   ------------------------------------------------------------------ */
function ParallaxIndex({ value }: { value: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "-18%"]);

  return (
    <div ref={ref} className="overflow-hidden pointer-events-none select-none">
      <motion.span
        style={{ y }}
        className="block font-black text-[clamp(5rem,14vw,13rem)] leading-none text-foreground/[0.04] tabular-nums"
      >
        {value}
      </motion.span>
    </div>
  );
}

/* ------------------------------------------------------------------
   Single feature row
   ------------------------------------------------------------------ */
function FeatureRow({
  feature,
  flip,
}: {
  feature: (typeof FEATURES)[0];
  flip: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.6, ease: "easeOut" }}
      className={`relative flex flex-col lg:flex-row items-start lg:items-center gap-6 lg:gap-0 py-16 sm:py-20 border-b border-border ${
        flip ? "lg:flex-row-reverse" : ""
      }`}
    >
      {/* giant background index number */}
      <div className="absolute inset-0 flex items-center overflow-hidden pointer-events-none">
        <ParallaxIndex value={feature.index} />
      </div>

      {/* left / right: tag only */}
      <div className="relative z-10 lg:w-1/4 flex flex-col gap-3">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
          {feature.tag}
        </span>
      </div>

      {/* centre: big title */}
      <div className="relative z-10 lg:w-2/4 lg:px-10">
        <h3 className="font-black text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.04] tracking-tight text-foreground whitespace-pre-line">
          {feature.title}
        </h3>
        <p className="mt-5 text-base sm:text-lg text-muted leading-relaxed max-w-lg">
          {feature.body}
        </p>
      </div>

      {/* right / left: stat callout */}
      <div className="relative z-10 lg:w-1/4 flex lg:justify-end">
        <div className="flex flex-col gap-1 border-l-2 border-primary pl-5">
          <span className="font-black text-3xl sm:text-4xl text-primary leading-none tabular-nums">
            {feature.stat.value}
          </span>
          <span className="text-xs font-semibold text-muted leading-snug max-w-[120px]">
            {feature.stat.label}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------
   Subject marquee — fills the bottom seam
   ------------------------------------------------------------------ */
const SUBJECTS = [
  "IGCSE Maths","IAL Physics","IGCSE Chemistry","IAL Further Maths",
  "IGCSE Biology","IAL Economics","IGCSE Accounting","IAL Chemistry",
  "IGCSE Physics","IAL Biology","IGCSE English","IAL Business",
];

function SubjectMarquee() {
  const row = [...SUBJECTS, ...SUBJECTS];
  return (
    <div className="relative border-t border-border bg-background py-4 overflow-hidden">
      <div className="flex w-max animate-[marquee_38s_linear_infinite] gap-3 pr-3">
        {row.map((s, i) => (
          <span
            key={i}
            className="flex items-center gap-2 px-4 py-1.5 rounded-full border border-border bg-surface text-[12px] font-bold text-muted whitespace-nowrap"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
            {s}
          </span>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-background to-transparent" />
    </div>
  );
}

/* ------------------------------------------------------------------
   Section
   ------------------------------------------------------------------ */
export function FeaturesSection() {
  return (
    <section
      id="features"
      className="relative w-full bg-background scroll-mt-20 overflow-hidden"
    >
      <div className="relative max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">

        {/* section header */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="pt-20 sm:pt-28 pb-6 border-b border-border"
        >
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground leading-[1.05] max-w-xl">
              Built for how a real
              <br />classroom actually works.
            </h2>
            <p className="text-base text-muted leading-relaxed max-w-sm sm:text-right pb-1">
              Six features that cover the full cycle — from scanning a paper to a parent
              reading the score.
            </p>
          </div>
        </motion.div>

        {/* feature rows */}
        <div>
          {FEATURES.map((feature, i) => (
            <FeatureRow key={feature.index} feature={feature} flip={i % 2 === 1} />
          ))}
        </div>

      </div>


    </section>
  );
}
