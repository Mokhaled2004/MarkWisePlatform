"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

export function SectionHeading({
  pill,
  title,
  description,
  align = "center",
}: {
  pill: string;
  title: ReactNode;
  description?: string;
  align?: "center" | "left";
}) {
  const alignment =
    align === "center" ? "items-center text-center mx-auto" : "items-start text-left";

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className={`flex flex-col gap-4 max-w-3xl ${alignment}`}
    >
      {pill ? (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-primary-light text-primary border border-primary/20">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          {pill}
        </span>
      ) : null}
      <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground leading-[1.05]">
        {title}
      </h2>
      {description ? (
        <p className="text-base sm:text-lg text-muted leading-relaxed max-w-2xl">
          {description}
        </p>
      ) : null}
    </motion.div>
  );
}
