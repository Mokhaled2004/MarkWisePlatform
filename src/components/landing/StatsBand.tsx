"use client";

import { motion, useMotionValue, useTransform, useInView, animate } from "framer-motion";
import { useEffect, useRef } from "react";

function AnimatedNumber({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const value = useMotionValue(0);
  const rounded = useTransform(value, (v) => Math.round(v).toString());

  useEffect(() => {
    if (inView) {
      const controls = animate(value, to, { duration: 1.6, ease: "easeOut" });
      return () => controls.stop();
    }
  }, [inView, to, value]);

  return (
    <span ref={ref} className="tabular-nums">
      <motion.span>{rounded}</motion.span>
      {suffix}
    </span>
  );
}

const STATS = [
  {
    value: 70,
    suffix: "%",
    label: "Less time marking",
    note: "per teacher, per term",
  },
  {
    value: 24,
    suffix: "h",
    label: "Faster feedback",
    note: "from days to hours",
  },
  {
    value: 100,
    suffix: "%",
    label: "Mark-scheme coverage",
    note: "every IGCSE & IAL subject",
  },
  {
    value: 1,
    suffix: "",
    label: "Source of truth",
    note: "teacher, student & parent",
  },
];

export function StatsBand() {
  return (
    <section className="w-full bg-secondary overflow-hidden">
      <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-white/8">
          {STATS.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.1, ease: "easeOut" }}
              className={`flex flex-col gap-2 px-8 sm:px-10 py-12 sm:py-14 ${
                i >= 2 ? "border-t border-white/8 lg:border-t-0" : ""
              }`}
            >
              {/* big number */}
              <span className="text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-none">
                <AnimatedNumber to={stat.value} suffix={stat.suffix} />
              </span>

              {/* label */}
              <span className="text-sm sm:text-base font-bold text-white/85 mt-1">
                {stat.label}
              </span>

              {/* note with amber dot */}
              <span className="flex items-center gap-2 text-xs font-semibold text-white/35">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                {stat.note}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
