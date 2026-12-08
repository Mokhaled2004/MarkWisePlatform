import { NextResponse } from "next/server";
import { handleDropLinkSubmit } from "@/lib/server/droplink";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> | { code: string } }
) {
  try {
    const resolvedParams = await params;
    const rawCode = resolvedParams?.code;
    const cleanCode = rawCode ? decodeURIComponent(rawCode).trim().toUpperCase() : "";
    return await handleDropLinkSubmit(request, cleanCode);
  } catch (err: unknown) {
    console.error("[Submit Assignment Error]:", err);
    const message = err instanceof Error ? err.message : "Failed to submit assignment.";
    return NextResponse.json({ error: message, detail: message }, { status: 500 });
  }
}
