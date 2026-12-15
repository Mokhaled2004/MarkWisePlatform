import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/server/auth-db";
import { getRuntimeCacheObject, putRuntimeCacheObject } from "@/lib/server/storage";

function sanitizeCacheKey(raw: string): string | null {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]/g, "");
  if (!cleaned || cleaned.length > 160) return null;
  return `cache/marked-pdfs/${cleaned}.pdf`;
}

function isAuthorized(req: Request): boolean {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  return Boolean(verifyToken(authHeader.slice(7).trim())?.sub);
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const objectKey = sanitizeCacheKey(searchParams.get("key") || "");
  if (!objectKey) {
    return NextResponse.json({ error: "Invalid cache key" }, { status: 400 });
  }
  const buf = await getRuntimeCacheObject(objectKey);
  if (!buf || buf.length === 0) {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=86400",
    },
  });
}

export async function PUT(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const objectKey = sanitizeCacheKey(searchParams.get("key") || "");
  if (!objectKey) {
    return NextResponse.json({ error: "Invalid cache key" }, { status: 400 });
  }
  try {
    const buf = Buffer.from(await req.arrayBuffer());
    if (buf.length === 0 || buf.length > 35 * 1024 * 1024) {
      return NextResponse.json({ error: "Invalid PDF size" }, { status: 400 });
    }
    await putRuntimeCacheObject(objectKey, buf, "application/pdf");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
