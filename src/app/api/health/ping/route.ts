import { NextResponse } from "next/server";
import { warmupNeon } from "@/lib/db";

/**
 * Lightweight endpoint to keep Neon warm and check DB connectivity.
 * Can be called periodically or pre-warmed on landing page visits.
 */
export async function GET(request: Request) {
  // Only execute when invoked at runtime, ignore build-time prerender
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return NextResponse.json({ status: "build_skip" });
  }
  const isAlive = await warmupNeon();
  return NextResponse.json({
    status: isAlive ? "warm" : "waking",
    timestamp: new Date().toISOString(),
    database: "Neon PostgreSQL",
  });
}
