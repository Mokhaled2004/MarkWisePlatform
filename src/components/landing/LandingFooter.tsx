"use client";

import Image from "next/image";
import Link from "next/link";

const FOOTER_COLUMNS = [
  {
    heading: "Platform",
    links: [
      { label: "Features", href: "#features" },
      { label: "How It Works", href: "#how-it-works" },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    heading: "Product",
    links: [
      { label: "Teacher Dashboard", href: "/dashboard" },
      { label: "Grading Queue", href: "/dashboard/grading" },
      { label: "Reports", href: "/dashboard/reports" },
      { label: "Leaderboard", href: "/dashboard/leaderboard" },
    ],
  },
  {
    heading: "Support",
    links: [
      { label: "Sign In", href: "/login" },
      { label: "Contact", href: "mailto:support@markwise.app" },
    ],
  },
];

export function LandingFooter() {
  return (
    <footer className="w-full bg-secondary text-white">
      <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-14 py-14 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Brand column */}
          <div className="lg:col-span-5 flex flex-col gap-4 max-w-sm">
            <Link href="/" className="flex items-center gap-3 group">
              <Image
                src="/logo.png"
                alt="MarkWise Logo"
                width={38}
                height={38}
                style={{ width: "auto", height: "auto" }}
                className="object-contain invert brightness-200"
                priority
              />
              <span className="font-extrabold text-2xl tracking-tight font-title text-white">
                MarkWise
              </span>
            </Link>
            <p className="text-sm text-white/60 leading-relaxed">
              The automated exam corrector for IGCSE &amp; A-Level classrooms. Grade
              handwritten scripts against official mark schemes, and keep students,
              teachers and parents on the same page.
            </p>
          </div>

          {/* Link columns */}
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.heading} className="lg:col-span-2 sm:col-span-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/40 mb-4">
                {column.heading}
              </h3>
              <ul className="space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm font-semibold text-white/70 hover:text-primary transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-white/45 font-light">
            {new Date().getFullYear()} MarkWise. All rights reserved.
          </p>
          <p className="text-xs text-white/45 font-light">
            Built for teachers who&apos;d rather teach than mark.
          </p>
        </div>
      </div>
    </footer>
  );
}
