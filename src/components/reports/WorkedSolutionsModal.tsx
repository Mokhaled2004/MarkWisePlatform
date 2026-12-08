"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";

interface WorkedSolutionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  paperId: string | null;
  title: string;
}

export function WorkedSolutionsModal({
  isOpen,
  onClose,
  paperId,
  title,
}: WorkedSolutionsModalProps) {
  const [questions, setQuestions] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeQ, setActiveQ] = useState<number | "ALL">(1);

  useEffect(() => {
    if (!isOpen || !paperId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/reports/solution-images?paper_id=${encodeURIComponent(paperId)}&list=1`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: number[] = Array.isArray(data.questions) ? data.questions : [];
        setQuestions(list);
        if (list.length > 0) setActiveQ(list[0]);
      })
      .catch(() => {
        if (!cancelled) setQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, paperId]);

  const imgUrl = (q: number) =>
    `/api/reports/solution-images?paper_id=${encodeURIComponent(paperId || "")}&q=${q}`;

  return (
    <AnimatePresence>
      {isOpen && paperId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl border border-border shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#26192e] text-white flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  Official Worked Solutions
                </p>
                <h2 className="text-base font-extrabold truncate">{title}</h2>
                <p className="text-[11px] text-white/70 font-mono truncate">{paperId}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80 cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Question Pills */}
            {questions.length > 0 && (
              <div className="px-6 py-3 border-b border-border bg-surface-hover/50 flex items-center gap-1.5 flex-wrap shrink-0">
                {questions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setActiveQ(q)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      activeQ === q
                        ? "bg-[#26192e] text-white shadow-xs"
                        : "bg-white border border-border text-foreground hover:bg-muted-light"
                    }`}
                  >
                    Question {q}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setActiveQ("ALL")}
                  className={`ml-auto px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    activeQ === "ALL"
                      ? "bg-primary text-white shadow-xs"
                      : "bg-white border border-border text-primary hover:bg-primary/10"
                  }`}
                >
                  View All ({questions.length})
                </button>
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 bg-[#fbf9f5]">
              {loading ? (
                <div className="py-16 flex justify-center">
                  <CatLoader size="md" text="Loading worked solutions..." />
                </div>
              ) : questions.length === 0 ? (
                <div className="py-16 text-center text-xs text-muted">
                  No worked-solution images found for <span className="font-mono font-bold">{paperId}</span>.
                </div>
              ) : activeQ === "ALL" ? (
                <div className="space-y-6">
                  {questions.map((q) => (
                    <div
                      key={q}
                      className="rounded-2xl border border-border bg-white overflow-hidden shadow-xs"
                    >
                      <div className="px-4 py-2.5 bg-[#26192e] text-white flex items-center justify-between text-xs font-bold">
                        <span>Question {q}</span>
                        <a
                          href={imgUrl(q)}
                          download={`${paperId}_Q${String(q).padStart(2, "0")}.jpg`}
                          className="text-[11px] text-amber-300 hover:underline"
                        >
                          Download
                        </a>
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgUrl(q)}
                        alt={`Worked Solution Q${q}`}
                        className="w-full h-auto block"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-white overflow-hidden shadow-xs">
                  <div className="px-4 py-2.5 bg-[#26192e] text-white flex items-center justify-between text-xs font-bold">
                    <span>Question {activeQ}</span>
                    <a
                      href={imgUrl(activeQ)}
                      download={`${paperId}_Q${String(activeQ).padStart(2, "0")}.jpg`}
                      className="text-[11px] text-amber-300 hover:underline"
                    >
                      Download Image
                    </a>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgUrl(activeQ)}
                    alt={`Worked Solution Q${activeQ}`}
                    className="w-full h-auto block"
                  />
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
