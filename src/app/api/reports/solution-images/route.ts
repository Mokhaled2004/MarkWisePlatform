import { NextResponse } from "next/server";
import { readdir, readFile } from "fs/promises";
import path from "path";
import { getStorageProvider, listDataKeys, readDataFile } from "@/lib/server/storage";

const DATA_DIR = path.resolve(process.cwd(), "..", "AutoIGCSECorrector", "data");

function normalizeLegacyPaperId(paperId: string): string[] {
  const raw = paperId.trim().toLowerCase();
  const candidates = [raw];
  // Legacy format: paper-wst01-may2025-p1 -> wst01_01_may2025
  const m = /^paper-([a-z0-9]+)-([a-z]+)(\d{4})-p(\d+)$/i.exec(raw);
  if (m) {
    const [, subj, sess, yr, pNum] = m;
    candidates.push(`${subj}_${pNum.padStart(2, "0")}_${sess.slice(0, 3)}${yr}`);
  }
  return candidates;
}

async function findPaperImagesDir(paperId: string): Promise<string | null> {
  const targets = new Set(normalizeLegacyPaperId(paperId));
  try {
    const subjects = await readdir(DATA_DIR, { withFileTypes: true });
    for (const sub of subjects) {
      if (!sub.isDirectory()) continue;
      const subPath = path.join(DATA_DIR, sub.name);
      const children = await readdir(subPath, { withFileTypes: true });
      for (const ch of children) {
        if (!ch.isDirectory()) continue;
        const chPath = path.join(subPath, ch.name);
        if (targets.has(ch.name.toLowerCase())) {
          return path.join(chPath, "images");
        }
        // Check 1 level deeper (Subject -> UnitGroup -> PaperBase)
        const grandChildren = await readdir(chPath, { withFileTypes: true }).catch(() => []);
        for (const gc of grandChildren) {
          if (gc.isDirectory() && targets.has(gc.name.toLowerCase())) {
            return path.join(chPath, gc.name, "images");
          }
        }
      }
    }
  } catch {}
  return null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const paperId = String(searchParams.get("paper_id") || "").trim();
    const listMode = searchParams.get("list") === "1";
    const qRaw = String(searchParams.get("q") || "").trim();
    const qNum = parseInt(qRaw, 10);

    if (listMode && paperId) {
      const qNums = new Set<number>();
      const extractQ = (name: string) => {
        const m = /_q(\d+)\.(?:jpg|jpeg|png)$/i.exec(name);
        if (m) qNums.add(parseInt(m[1], 10));
      };
      const imagesDir = await findPaperImagesDir(paperId);
      if (imagesDir) {
        const files = await readdir(imagesDir).catch(() => []);
        files.forEach(extractQ);
      }
      if (qNums.size === 0 && getStorageProvider() === "cloud-http") {
        const candidates = new Set(normalizeLegacyPaperId(paperId));
        const keys = await listDataKeys();
        keys.forEach((k) => {
          const low = k.toLowerCase();
          if (Array.from(candidates).some((c) => low.includes(`/${c}/images/`))) {
            extractQ(k);
          }
        });
      }
      return NextResponse.json({
        questions: Array.from(qNums).sort((a, b) => a - b),
      });
    }

    if (!paperId || Number.isNaN(qNum) || qNum < 1) {
      return NextResponse.json({ error: "paper_id and valid q are required" }, { status: 400 });
    }

    const q2 = String(qNum).padStart(2, "0");
    const imagesDir = await findPaperImagesDir(paperId);
    if (imagesDir) {
      const files = await readdir(imagesDir).catch(() => []);
      const match = files.find((f) => {
        const lower = f.toLowerCase();
        return (
          (lower.includes(`_q${q2}.`) || lower.includes(`_q${qNum}.`)) &&
          /\.(jpg|jpeg|png)$/i.test(lower)
        );
      });

      if (match) {
        const buf = await readFile(path.join(imagesDir, match));
        const isPng = match.toLowerCase().endsWith(".png");
        return new NextResponse(buf, {
          status: 200,
          headers: {
            "Content-Type": isPng ? "image/png" : "image/jpeg",
            "Cache-Control": "no-store",
          },
        });
      }
    }

    // Cloud B2 Data bucket fallback
    if (getStorageProvider() === "cloud-http") {
      const candidates = new Set(normalizeLegacyPaperId(paperId));
      const keys = await listDataKeys();
      const b2Match = keys.find((k) => {
        const low = k.toLowerCase();
        const inPaper = Array.from(candidates).some((c) => low.includes(`/${c}/images/`));
        return (
          inPaper &&
          (low.includes(`_q${q2}.`) || low.includes(`_q${qNum}.`)) &&
          /\.(jpg|jpeg|png)$/i.test(low)
        );
      });
      if (b2Match) {
        const buf = await readDataFile(b2Match);
        const isPng = b2Match.toLowerCase().endsWith(".png");
        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type": isPng ? "image/png" : "image/jpeg",
            "Cache-Control": "no-store",
          },
        });
      }
    }

    return NextResponse.json({ error: `Solution image for Q${q2} not found` }, { status: 404 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load solution image" },
      { status: 500 }
    );
  }
}
