import { NextResponse } from "next/server";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { readSubmissionFile, getMimeType } from "@/lib/server/storage";
import { buildPdfFileName } from "@/lib/pdf-filename";
import { authorizeSubmissionById } from "@/lib/server/submission-auth";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "Missing submission id." }, { status: 400 });
    }

    const access = await authorizeSubmissionById(request, id);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const rows = await withDbRetry(async () => {
      return await db
        .select({
          id: studentSubmissions.id,
          file_path: studentSubmissions.file_path,
          student_name: studentSubmissions.student_name,
          asgTitle: assignments.title,
        })
        .from(studentSubmissions)
        .leftJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
        .where(eq(studentSubmissions.id, id))
        .limit(1);
    });

    const sub = rows[0];
    if (!sub || !sub.file_path) {
      return NextResponse.json(
        { error: "Original student paper file is not available for this submission." },
        { status: 404 }
      );
    }

    const fileBuf = await readSubmissionFile(sub.file_path);
    const mime = getMimeType(path.basename(sub.file_path));
    const ext = path.extname(sub.file_path).replace(/^\./, "") || "pdf";
    const fileName = buildPdfFileName(sub.student_name, sub.asgTitle, "Submitted_Paper", ext);

    return new NextResponse(new Uint8Array(fileBuf), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(fileBuf.length),
        "Content-Disposition": `inline; filename="${fileName}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load source file";
    const status = msg.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
