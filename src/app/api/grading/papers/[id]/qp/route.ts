import { NextResponse } from "next/server";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { getStorageProvider, listDataKeys, readDataFile } from "@/lib/server/storage";

const DATA_DIR = path.resolve(process.cwd(), "..", "AutoIGCSECorrector", "data");

function buildCandidates(paperId: string): string[] {
  const raw = paperId.trim().toLowerCase();
  const candidates = [raw];
  const m = /^paper-([a-z0-9]+)-([a-z]+)(\d{4})-p(\d+)$/i.exec(raw);
  if (m) {
    const [, subj, sess, yr, pNum] = m;
    candidates.push(`${subj}_${pNum.padStart(2, "0")}_${sess.slice(0, 3)}${yr}`);
  }
  return candidates;
}

async function findLocalQpPdf(candidates: Set<string>, qpFilename?: string | null): Promise<{ name: string; bytes: Buffer } | null> {
  const targetName = qpFilename ? qpFilename.toLowerCase() : null;
  try {
    const subjects = await readdir(DATA_DIR, { withFileTypes: true });
    for (const sub of subjects) {
      if (!sub.isDirectory()) continue;
      const subPath = path.join(DATA_DIR, sub.name);
      const children = await readdir(subPath, { withFileTypes: true });
      for (const ch of children) {
        if (!ch.isDirectory()) continue;
        const chPath = path.join(subPath, ch.name);
        const dirsToCheck: string[] = [];
        if (candidates.has(ch.name.toLowerCase())) {
          dirsToCheck.push(path.join(chPath, "source"));
        }
        const grandChildren = await readdir(chPath, { withFileTypes: true }).catch(() => []);
        for (const gc of grandChildren) {
          if (gc.isDirectory() && candidates.has(gc.name.toLowerCase())) {
            dirsToCheck.push(path.join(chPath, gc.name, "source"));
          }
        }
        for (const srcDir of dirsToCheck) {
          const files = await readdir(srcDir).catch(() => []);
          const match = files.find((f) => {
            const low = f.toLowerCase();
            return (targetName && low === targetName) || (low.endsWith(".pdf") && low.includes("_qp"));
          });
          if (match) {
            const bytes = await readFile(path.join(srcDir, match));
            return { name: match, bytes };
          }
        }
      }
    }
  } catch {
    // ignore missing local data dir
  }
  return null;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const paperId = decodeURIComponent(id || "").trim();
    if (!paperId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    let qpFilename: string | null = null;
    try {
      const dbUrl = process.env.DATABASE_URL;
      if (dbUrl) {
        const sql = neon(dbUrl);
        const rows = await sql.query(
          "SELECT qp_filename FROM exam_papers WHERE id = $1 LIMIT 1",
          [paperId]
        );
        qpFilename = (rows[0] as any)?.qp_filename || null;
      }
    } catch {
      // fallback to key search
    }

    const candidates = new Set(buildCandidates(paperId));

    // 1. Check cloud storage (B2 / S3)
    if (getStorageProvider() === "cloud-http") {
      const keys = await listDataKeys();
      const targetName = qpFilename ? qpFilename.toLowerCase() : null;
      const matchKey =
        keys.find((k) => {
          const low = k.toLowerCase();
          return (
            Array.from(candidates).some((c) => low.includes(`/${c}/source/`)) &&
            ((targetName && low.endsWith(`/${targetName}`)) || (low.endsWith(".pdf") && low.includes("_qp")))
          );
        }) ||
        (targetName ? keys.find((k) => k.toLowerCase().endsWith(`/${targetName}`)) : undefined) ||
        keys.find((k) => {
          const low = k.toLowerCase();
          return Array.from(candidates).some((c) => low.includes(c)) && low.endsWith("_qp.pdf");
        });

      if (matchKey) {
        const bytes = await readDataFile(matchKey);
        const fileName = path.basename(matchKey);
        return new NextResponse(new Uint8Array(bytes), {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="${fileName}"`,
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }

    // 2. Fallback to local disk
    const localHit = await findLocalQpPdf(candidates, qpFilename);
    if (localHit) {
      return new NextResponse(new Uint8Array(localHit.bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${localHit.name}"`,
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    return NextResponse.json({ error: "Question paper PDF not found." }, { status: 404 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load question paper PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
