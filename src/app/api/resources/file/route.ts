import { NextResponse } from "next/server";
import path from "node:path";
import { readResourceFile, getMimeType } from "@/lib/server/storage";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPath = searchParams.get("path");
    const download = searchParams.get("download") === "1";

    if (!rawPath) {
      return NextResponse.json({ error: "Missing resource path." }, { status: 400 });
    }

    const buf = await readResourceFile(rawPath);
    const baseName = path.basename(rawPath).replace(/^\d+_/, "") || "resource.pdf";
    const contentType = getMimeType(baseName);

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${baseName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Resource not found.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
