import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { studentSubmissions } from "@/lib/db/schema";
import {
  deleteVoiceNoteFile,
  readVoiceNoteFile,
  saveVoiceNoteFile,
} from "@/lib/server/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const qIdx = Number(searchParams.get("q"));
    if (!Number.isInteger(qIdx) || qIdx < 0) {
      return NextResponse.json({ error: "Invalid question index" }, { status: 400 });
    }

    const rows = await withDbRetry(() =>
      db.select().from(studentSubmissions).where(eq(studentSubmissions.id, id)).limit(1)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const rd = (rows[0].report_data as Record<string, any> | null) || {};
    const qs: any[] = Array.isArray(rd.questions) ? rd.questions : [];
    const vn = qs[qIdx]?.voice_note;
    if (!vn?.path) {
      return NextResponse.json({ error: "Voice note not found" }, { status: 404 });
    }

    const buf = await readVoiceNoteFile(String(vn.path));
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": String(vn.content_type || "audio/webm"),
        "Content-Length": String(buf.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("GET /api/grading/[id]/voice-note error:", err);
    return NextResponse.json({ error: "Failed to load voice note" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");
    const qIdx = Number(formData.get("questionIndex"));
    const durationSec = Math.max(1, Math.round(Number(formData.get("durationSec") || 1)));

    if (!(file instanceof File) || !Number.isInteger(qIdx) || qIdx < 0) {
      return NextResponse.json({ error: "file and valid questionIndex are required" }, { status: 400 });
    }

    const rows = await withDbRetry(() =>
      db.select().from(studentSubmissions).where(eq(studentSubmissions.id, id)).limit(1)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const sub = rows[0];
    const rd = ((sub.report_data as Record<string, any> | null) || {}) as Record<string, any>;
    const qs: any[] = Array.isArray(rd.questions) ? rd.questions.map((q) => ({ ...q })) : [];
    if (!qs[qIdx]) {
      return NextResponse.json({ error: "Question not found in report" }, { status: 404 });
    }

    const prevPath = qs[qIdx]?.voice_note?.path ? String(qs[qIdx].voice_note.path) : null;
    const bytes = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || "audio/webm";
    const ext = contentType.includes("mp4") || contentType.includes("m4a") ? "m4a" : "webm";

    const storedPath = await saveVoiceNoteFile({
      submissionId: id,
      questionIndex: qIdx,
      filename: `note.${ext}`,
      bytes,
      contentType,
    });

    if (prevPath && prevPath !== storedPath) {
      await deleteVoiceNoteFile(prevPath);
    }

    const voiceNote = {
      path: storedPath,
      content_type: contentType,
      duration_sec: durationSec,
      created_at: new Date().toISOString(),
    };
    qs[qIdx] = { ...qs[qIdx], voice_note: voiceNote };

    await withDbRetry(() =>
      db
        .update(studentSubmissions)
        .set({ report_data: { ...rd, questions: qs } })
        .where(eq(studentSubmissions.id, id))
    );

    return NextResponse.json({ ok: true, voice_note: voiceNote });
  } catch (err) {
    console.error("POST /api/grading/[id]/voice-note error:", err);
    return NextResponse.json({ error: "Failed to save voice note" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const qIdx = Number(searchParams.get("q"));
    if (!Number.isInteger(qIdx) || qIdx < 0) {
      return NextResponse.json({ error: "Invalid question index" }, { status: 400 });
    }

    const rows = await withDbRetry(() =>
      db.select().from(studentSubmissions).where(eq(studentSubmissions.id, id)).limit(1)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const sub = rows[0];
    const rd = ((sub.report_data as Record<string, any> | null) || {}) as Record<string, any>;
    const qs: any[] = Array.isArray(rd.questions) ? rd.questions.map((q) => ({ ...q })) : [];
    const prevPath = qs[qIdx]?.voice_note?.path ? String(qs[qIdx].voice_note.path) : null;

    if (prevPath) {
      await deleteVoiceNoteFile(prevPath);
    }

    if (qs[qIdx]) {
      const copy = { ...qs[qIdx] };
      delete copy.voice_note;
      qs[qIdx] = copy;
      await withDbRetry(() =>
        db
          .update(studentSubmissions)
          .set({ report_data: { ...rd, questions: qs } })
          .where(eq(studentSubmissions.id, id))
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/grading/[id]/voice-note error:", err);
    return NextResponse.json({ error: "Failed to delete voice note" }, { status: 500 });
  }
}
