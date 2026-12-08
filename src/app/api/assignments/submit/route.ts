import { NextResponse } from "next/server";
import { handleDropLinkSubmit } from "@/lib/server/droplink";

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const codeParam = searchParams.get("code");
    const cleanCode = codeParam ? decodeURIComponent(codeParam).trim().toUpperCase() : "";
    return await handleDropLinkSubmit(request, cleanCode);
  } catch (err: unknown) {
    console.error("[Submit Assignment Error]:", err);
    const message = err instanceof Error ? err.message : "Failed to submit assignment.";
    return NextResponse.json({ error: message, detail: message }, { status: 500 });
  }
}
