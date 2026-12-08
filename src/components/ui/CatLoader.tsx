"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import catAnimationData from "./cat-loader-data.json";

// Dynamically import DotLottieReact with SSR disabled for Next.js App Router
const DotLottieReact = dynamic(
  () => import("@lottiefiles/dotlottie-react").then((mod) => mod.DotLottieReact),
  {
    ssr: false,
    loading: () => null,
  }
);

export interface CatLoaderProps {
  message?: string;
  submessage?: string;
  text?: string;
  size?: number | "sm" | "md" | "lg" | "xl";
  speed?: number; // animation speed multiplier, defaults to 1.8 for fast snappy playback
  className?: string;
  fullScreen?: boolean;
  inline?: boolean;
}

export function CatLoader({
  message,
  submessage,
  text,
  size = 140,
  speed = 1.8,
  className = "",
  fullScreen = false,
  inline = false,
}: CatLoaderProps) {
  // Prevent SSR/Client hydration mismatch by ensuring mounted state
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const resolvedSize: number =
    typeof size === "number"
      ? size
      : size === "sm"
      ? 24
      : size === "md"
      ? 80
      : size === "lg"
      ? 140
      : size === "xl"
      ? 200
      : 140;

  const displayMessage = text || message;
  const isMini = inline || resolvedSize <= 36;

  // Mini / Inline mode for buttons, small badges, and action bars
  if (isMini) {
    return (
      <span className="inline-flex items-center gap-2">
        <span
          style={{ width: `${resolvedSize}px`, height: `${resolvedSize}px` }}
          className={`inline-flex items-center justify-center shrink-0 overflow-hidden select-none pointer-events-none leading-none ${className}`}
        >
          {mounted && (
            <DotLottieReact
              data={catAnimationData}
              loop
              autoplay
              speed={speed}
              style={{ width: "100%", height: "100%" }}
            />
          )}
        </span>
        {displayMessage && <span>{displayMessage}</span>}
      </span>
    );
  }

  const content = (
    <div
      className={`flex flex-col items-center justify-center text-center p-4 select-none animate-in fade-in duration-200 ${className}`}
    >
      <div
        style={{ width: `${resolvedSize}px`, height: `${resolvedSize}px` }}
        className="flex items-center justify-center overflow-hidden shrink-0"
      >
        {mounted && (
          <DotLottieReact
            data={catAnimationData}
            loop
            autoplay
            speed={speed}
            style={{ width: "100%", height: "100%" }}
          />
        )}
      </div>

      {displayMessage && (
        <h3 className="text-sm md:text-base font-bold text-foreground tracking-tight mt-1 font-title">
          {displayMessage}
        </h3>
      )}

      {submessage && (
        <p className="text-xs text-muted mt-1 max-w-sm leading-relaxed font-sans">
          {submessage}
        </p>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        {content}
      </div>
    );
  }

  return content;
}

export default CatLoader;
