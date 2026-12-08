import { NextResponse } from "next/server";
import { buildAuditAppendixPdfBytes } from "@/lib/server/diagnostic-pdf";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const reportData =
      payload && typeof payload === "object" && "report" in payload
        ? payload.report
        : payload;

    if (!reportData || typeof reportData !== "object") {
      return NextResponse.json({ error: "Invalid report payload." }, { status: 400 });
    }

    const pdfBytes = await buildAuditAppendixPdfBytes(reportData as Record<string, any>);
    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Audit appendix PDF export failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
