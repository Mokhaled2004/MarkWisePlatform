import { NextResponse } from "next/server";
import { buildStudentProgressPdfBytes } from "@/lib/server/diagnostic-pdf";

export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => ({}));
    const pdfBytes = await buildStudentProgressPdfBytes(payload);
    const slug = String(payload?.student_name || "Student").replace(/[^a-zA-Z0-9_-]+/g, "_");
    const filename = `MarkWise_${slug}_Progress_Summary.pdf`;

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to generate student progress PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
