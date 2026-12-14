import {
  StampConfig,
  DEFAULT_STAMP_CONFIG,
  CommentTheme,
  CommentFont,
  renderStampPng,
  applyStampToPdfBytes,
} from "@/lib/stamper";
import { fetchSyllabusLookupMaps, resolveSyllabusTopicName } from "@/lib/syllabus-lookup";

const COMMENT_THEMES: Record<CommentTheme, { bg: string; edge: string; ink: string }> = {
  cream: { bg: "#fff8e8", edge: "#e8c98a", ink: "#3a2a12" },
  white: { bg: "#ffffff", edge: "#c9ced9", ink: "#1d2433" },
  rose: { bg: "#fff0f0", edge: "#f0b4b4", ink: "#4a1418" },
  blue: { bg: "#eef5ff", edge: "#a9c6ee", ink: "#10294d" },
  mint: { bg: "#eefaf2", edge: "#9fd3b2", ink: "#10381f" },
};

const FONT_FAMILIES: Record<CommentFont, string> = {
  hand: "'Kalam', 'Segoe Script', 'Comic Sans MS', cursive, sans-serif",
  neat: "'Patrick Hand', 'Segoe Print', 'Comic Sans MS', cursive, sans-serif",
  cursive: "'Caveat', 'Segoe Script', cursive, sans-serif",
  printed: "'Inter', system-ui, -apple-system, sans-serif",
};

/**
 * Ensures Google Fonts used on annotation canvases are loaded before rendering
 * the first card, preventing the first card from falling back to a system font.
 */
async function ensureAnnotationFontsLoaded(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    await document.fonts.ready;
    await Promise.allSettled([
      document.fonts.load("400 16px 'Kalam'"),
      document.fonts.load("700 16px 'Kalam'"),
      document.fonts.load("400 16px 'Patrick Hand'"),
      document.fonts.load("700 16px 'Caveat'"),
      document.fonts.load("400 16px 'Caveat'"),
      document.fonts.load("600 16px 'Inter'"),
      document.fonts.load("800 16px 'Inter'"),
    ]);
  } catch {
    // Ignore font loading errors; fallback fonts will be used.
  }
}

export interface NormalizedMarkPoint {
  code: string;
  badge: string;
  awarded: boolean;
  reason: string;
}

export interface NormalizedPart {
  label: string;
  awarded: number;
  total: number;
  feedback: string;
  markPoints?: NormalizedMarkPoint[];
  studentAnswer?: string;
  workingSummary?: string;
}

export interface NormalizedQuestion {
  qLabel: string;
  awarded: number;
  total: number;
  note: string;
  parts: NormalizedPart[];
  pageHint: number | null;
  pages?: number[];
}

/**
 * Formats an Edexcel mark token per Badges.md Step 2:
 * - Earned (green): preserve token + qualifier (e.g. M1, A1, B1, dM1, A1ft, A1cso)
 * - Lost (red): same letter prefix with 0, dropping qualifiers (e.g. M0, A0, B0, dM0)
 */
export function formatBadgeLabel(rawCode: string, awarded: boolean): string {
  const cleaned = String(rawCode || "M1")
    .trim()
    .replace(/^[+xX✓✗]\s*/, "");
  const m = cleaned.match(/^([a-zA-Z]+)\s*(\d*)\s*(.*)$/);
  if (!m) return awarded ? cleaned || "M1" : "M0";
  const letters = m[1];
  const digits = m[2] || "1";
  const qualifier = (m[3] || "").replace(/\s+/g, "");
  if (awarded) {
    return `${letters}${digits}${qualifier}`;
  }
  return `${letters}0`;
}

function normalizeMarkPoints(raw: any): NormalizedMarkPoint[] {
  const arr: any[] = Array.isArray(raw) ? raw : [];
  return arr
    .filter((m) => m && typeof m === "object")
    .map((m) => {
      const code = String(m.code || "M1").trim();
      const awarded = Boolean(m.awarded);
      return {
        code,
        badge: formatBadgeLabel(code, awarded),
        awarded,
        reason: String(m.reason || "").trim(),
      };
    });
}

function stripLatexForCard(text: string): string {
  return String(text || "")
    .replace(/\$/g, "")
    .replace(/\\frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "($1/$2)")
    .replace(/\\(?:text|mathrm|mathbf|mathit)\s*\{([^}]*)\}/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\cap/g, "∩")
    .replace(/\\cup/g, "∪")
    .replace(/\\le(?:q)?/g, "≤")
    .replace(/\\ge(?:q)?/g, "≥")
    .replace(/\\approx/g, "≈")
    .replace(/\\sum/g, "Σ")
    .replace(/\\[,;!]/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPartBreakdownNote(part: NormalizedPart): string {
  const mps = part.markPoints ?? [];
  if (mps.length > 0) {
    const allBlank = mps.every(
      (mp) =>
        !mp.awarded &&
        /no\s+handwritten\s+work|not\s+attempted/i.test(mp.reason)
    );
    if (allBlank) {
      const codes = mps.map((mp) => mp.badge).join(" ");
      return `No relevant working was shown, so ${codes}.`;
    }
    const items = mps
      .map((mp) => {
        const cleanReason = stripLatexForCard(mp.reason).replace(/\.$/, "");
        return cleanReason ? `${mp.badge} – ${cleanReason}.` : `${mp.badge}.`;
      })
      .filter(Boolean);
    if (items.length > 0) return items.join(" ");
  }
  return stripLatexForCard(part.feedback || "");
}

function normalizeQuestion(raw: Record<string, any>, idx: number): NormalizedQuestion {
  const rawPages: number[] = Array.isArray(raw.pages)
    ? raw.pages.map((p: any) => Number(p)).filter((n: number) => Number.isFinite(n) && n >= 1)
    : typeof raw.page_number === "number" && raw.page_number >= 1
    ? [raw.page_number]
    : [];

  if (raw.grading && typeof raw.grading === "object") {
    const g = raw.grading;
    const awarded = Number(g.student_marks_awarded ?? g.marks_awarded ?? 0);
    const total = Number(
      g.total_marks_available ?? raw.paper_info?.total_marks ?? g.total_marks ?? 0
    );
    const rawParts: any[] = Array.isArray(g.parts_grading) ? g.parts_grading : [];
    const parts: NormalizedPart[] = rawParts.map((pt, pIdx) => ({
      label: String(pt.part_label || pt.label || pIdx + 1),
      awarded: Number(pt.marks_awarded ?? 0),
      total: Number(pt.marks_available ?? pt.total_marks ?? 0),
      feedback: String(pt.examiner_feedback || pt.feedback || "").trim(),
      markPoints: normalizeMarkPoints(pt.mark_points_awarded),
      studentAnswer: String(pt.student_answer_detected || pt.student_answer || "").trim(),
      workingSummary: String(pt.working_summary || pt.student_working || "").trim(),
    }));
    const missedPart = parts.find((p) => p.total > 0 && p.awarded < p.total && p.feedback);
    const note = String(
      g.question_feedback || missedPart?.feedback || parts[0]?.feedback || ""
    ).trim();
    const qNum = raw.question_number ?? raw.paper_info?.question_number ?? idx + 1;
    const pageHint =
      rawPages.length > 0
        ? Math.max(...rawPages)
        : typeof raw.page_number === "number" && raw.page_number >= 1
        ? raw.page_number
        : null;
    return { qLabel: `Question ${qNum}`, awarded, total, note, parts, pageHint, pages: rawPages };
  }

  const awarded = Number(
    raw.marks_awarded ?? raw.awarded_marks ?? raw.total_marks_awarded ?? 0
  );
  const total = Number(
    raw.total_marks ?? raw.max_marks ?? raw.total_marks_available ?? 0
  );
  const rawParts: any[] = Array.isArray(raw.parts) ? raw.parts : [];
  const parts: NormalizedPart[] = rawParts.map((pt, pIdx) => ({
    label: String(pt.part_label || pt.label || pIdx + 1),
    awarded: Number(pt.marks_awarded ?? 0),
    total: Number(pt.marks_available ?? pt.total_marks ?? 0),
    feedback: String(pt.examiner_feedback || pt.feedback || "").trim(),
    markPoints: normalizeMarkPoints(pt.mark_points_awarded),
    studentAnswer: String(pt.student_answer_detected || pt.student_answer || "").trim(),
    workingSummary: String(pt.working_summary || pt.student_working || "").trim(),
  }));
  const missedPart = parts.find((p) => p.total > 0 && p.awarded < p.total && p.feedback);
  const note = String(
    raw.examiner_feedback ||
      raw.overall_comment ||
      raw.feedback ||
      missedPart?.feedback ||
      parts[0]?.feedback ||
      ""
  ).trim();
  const pageHint =
    rawPages.length > 0
      ? Math.max(...rawPages)
      : typeof raw.page_number === "number" && raw.page_number >= 1
      ? raw.page_number
      : null;

  return {
    qLabel: `Question ${raw.question_number ?? idx + 1}`,
    awarded,
    total,
    note,
    parts,
    pageHint,
    pages: rawPages,
  };
}

function formatPartLabel(label: string): string {
  const clean = label.trim();
  return clean.startsWith("(") ? clean : `(${clean})`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width <= width) {
        line = t;
        continue;
      }
      if (line) out.push(line);
      while (ctx.measureText(word).width > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out;
}

function drawMiniMarksStamp(
  score: number,
  max: number,
  w: number,
  h: number,
  scale: number,
  ink: string
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(scale, scale);
  x.strokeStyle = x.fillStyle = ink;
  const u = h / 50;
  const HEAVY = "'Archivo Black', 'Arial Black', system-ui, sans-serif";

  x.lineWidth = 2.2 * u;
  x.beginPath();
  x.roundRect(1.5 * u, 1.5 * u, w - 3 * u, h - 3 * u, 9 * u);
  x.stroke();

  x.lineWidth = 0.8 * u;
  x.beginPath();
  x.roundRect(4.6 * u, 4.6 * u, w - 9.2 * u, h - 9.2 * u, 6.5 * u);
  x.stroke();

  const fit = (t: string, cy: number, maxW: number, sz: number) => {
    let s = sz;
    do {
      x.font = `900 ${s}px ${HEAVY}`;
      if (x.measureText(t).width <= maxW) break;
      s -= 0.5;
    } while (s > 3);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(t, w / 2, cy);
    x.textAlign = "left";
  };

  fit("Marks", h * 0.26, w - 14 * u, 12.5 * u);
  x.lineWidth = 1.2 * u;
  x.lineCap = "round";
  x.beginPath();
  x.moveTo(9 * u, h * 0.43);
  x.lineTo(w - 9 * u, h * 0.43);
  x.stroke();
  fit(`${score}/${max}`, h * 0.68, w - 14 * u, 20 * u);

  // Subtle distressed rubber-ink speckles
  let seed = (7 + Math.round(score)) * 9301 + 49297;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  x.save();
  x.globalCompositeOperation = "destination-out";
  for (let i = 0; i < Math.round(w * h * 0.08); i++) {
    const r = rnd() < 0.97 ? rnd() * 0.35 + 0.12 : rnd() * 0.9 + 0.35;
    x.globalAlpha = 0.5 + rnd() * 0.45;
    x.beginPath();
    x.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
  return c;
}

export function renderQuestionCardPng(
  q: NormalizedQuestion,
  config: StampConfig = DEFAULT_STAMP_CONFIG,
  widthPt?: number,
  scale = 3.5
): { dataUrl: string; w: number; h: number } {
  const width = widthPt ?? config.commentCardWidth ?? 265;
  const th = COMMENT_THEMES[config.commentTheme || "cream"];
  const fam = FONT_FAMILIES[config.commentFont || "hand"];
  const fs = config.commentFontSize || 10;
  const accentRed = config.color || "#d0101c";

  const m = document.createElement("canvas").getContext("2d");
  if (!m) return { dataUrl: "", w: width, h: 0 };

  const pad = 10;
  const stampH = Math.max(36, fs * 3.8);
  const stampW = stampH * 1.52;
  const headH = stampH + 4;

  const chipF = `700 ${Math.max(6.8, fs * 0.78)}px Inter, system-ui, sans-serif`;
  const chipH = Math.max(12, fs * 1.38);
  m.font = chipF;

  const chips: { t: string; x: number; row: number; w: number; p: NormalizedPart }[] = [];
  let cx = 0;
  let row = 0;
  for (const p of q.parts) {
    const t = `${formatPartLabel(p.label)} ${p.awarded}/${p.total}`;
    const w = m.measureText(t).width + 10;
    if (cx + w > width - pad * 2 - 6 && cx > 0) {
      cx = 0;
      row++;
    }
    chips.push({ t, x: cx, row, w, p });
    cx += w + 4;
  }
  const chipsH = chips.length ? (row + 1) * (chipH + 3) + 5 : 0;

  const lh = fs * (config.commentFont === "hand" ? 1.48 : 1.35);
  m.font = `400 ${fs}px ${fam}`;
  const lines = q.note ? wrapLines(m, stripLatexForCard(q.note), width - pad * 2 - 8) : [];
  const bodyH = lines.length * lh;

  // Per-part detailed mark badges (M1, A1, M0, dM0, A0) + examiner explanation (Screenshot 1 style)
  const hasPartDetails = q.parts.some((p) => (p.markPoints?.length ?? 0) > 0 || Boolean(p.feedback));
  const detailFontSize = Math.max(8, fs * 0.88);
  const detailLineH = detailFontSize * 1.38;
  const badgeFontSize = Math.max(7.2, fs * 0.76);
  const badgeH = Math.max(13, badgeFontSize * 1.75);
  const partLabelFont = `800 ${detailFontSize}px Inter, system-ui, sans-serif`;
  const detailTextFont = `400 ${detailFontSize * 1.06}px ${fam}`;
  const badgeFont = `800 ${badgeFontSize}px Inter, system-ui, sans-serif`;

  const preparedPartBlocks: Array<{
    part: NormalizedPart;
    badges: Array<{ label: string; earned: boolean; w: number }>;
    noteLines: string[];
    blockH: number;
  }> = [];

  let partsDetailTotalH = 0;
  if (hasPartDetails) {
    partsDetailTotalH += 10; // divider + top breathing room
    for (const p of q.parts) {
      m.font = badgeFont;
      const badges = (p.markPoints ?? []).map((mp) => ({
        label: mp.badge,
        earned: mp.awarded,
        w: Math.max(badgeH + 4, m.measureText(mp.badge).width + 10),
      }));
      const noteText = buildPartBreakdownNote(p);
      m.font = detailTextFont;
      const noteLines = noteText ? wrapLines(m, noteText, width - pad * 2 - 10) : [];
      const headerRowH = Math.max(badgeH, detailFontSize * 1.35) + 4;
      const blockH = headerRowH + noteLines.length * detailLineH + 8;
      preparedPartBlocks.push({ part: p, badges, noteLines, blockH });
      partsDetailTotalH += blockH;
    }
  }

  const isMissingMarks = q.total > 0 && q.awarded < q.total;
  const footerText = "Check worked solution at the end";
  const footerFontSize = Math.max(8.5, fs * 0.92);
  const footerFont = `700 ${footerFontSize}px Inter, system-ui, sans-serif`;
  m.font = footerFont;
  const footerLines = isMissingMarks ? wrapLines(m, footerText, width - pad * 2 - 14) : [];
  const footerLineH = footerFontSize * 1.35;
  const footerH = isMissingMarks ? footerLines.length * footerLineH + 16 : 0;

  const height =
    pad +
    headH +
    chipsH +
    bodyH +
    partsDetailTotalH +
    (isMissingMarks ? 8 : pad) +
    footerH;

  const c = document.createElement("canvas");
  c.width = Math.ceil(width * scale);
  c.height = Math.ceil(height * scale);
  const x = c.getContext("2d");
  if (!x) return { dataUrl: "", w: width, h: height };
  x.scale(scale, scale);

  // Card background + left red accent bar + optional dark footer
  x.save();
  x.beginPath();
  x.roundRect(0.6, 0.6, width - 1.2, height - 1.2, 9);
  x.fillStyle = th.bg;
  x.fill();
  x.clip();
  x.fillStyle = accentRed;
  x.fillRect(0, 0, 5, height);
  if (isMissingMarks && footerH > 0) {
    const fy = height - footerH;
    x.fillStyle = "#26192e";
    x.fillRect(0, fy, width, footerH);
  }
  x.restore();

  x.beginPath();
  x.roundRect(0.6, 0.6, width - 1.2, height - 1.2, 9);
  x.strokeStyle = th.edge;
  x.lineWidth = 1.1;
  x.stroke();

  const left = pad + 4;
  const ratio = q.total > 0 ? q.awarded / q.total : 0;
  const verdict =
    q.total <= 0
      ? ""
      : ratio >= 1
      ? "Full marks"
      : ratio >= 0.75
      ? "Strong work"
      : ratio >= 0.5
      ? "Good effort"
      : "Needs revision";

  x.fillStyle = th.ink;
  x.textBaseline = "middle";
  const room = width - stampW - pad * 2 - 8;
  let ts = fs * 1.5;
  do {
    x.font = `800 ${ts}px Inter, system-ui, sans-serif`;
    if (x.measureText(q.qLabel).width <= room) break;
    ts -= 0.5;
  } while (ts > 6);
  x.fillText(q.qLabel, left, pad + headH * 0.32);

  if (verdict) {
    const col = ratio >= 0.75 ? "#12753a" : ratio >= 0.5 ? "#9a5b00" : "#b3121d";
    x.font = `700 ${fs * 0.85}px Inter, system-ui, sans-serif`;
    x.fillStyle = col;
    x.fillText((ratio >= 1 ? "★ " : "● ") + verdict, left, pad + headH * 0.66, room);
  }

  // Tilted mini Marks stamp
  x.save();
  x.translate(width - stampW / 2 - pad + 2, pad - 2 + stampH / 2);
  x.rotate(-0.035);
  x.drawImage(
    drawMiniMarksStamp(q.awarded, q.total, stampW, stampH, scale, accentRed),
    -stampW / 2,
    -stampH / 2,
    stampW,
    stampH
  );
  x.restore();

  // Part-mark pill chips
  let y = pad + headH;
  for (const ch of chips) {
    const r = ch.p.total > 0 ? ch.p.awarded / ch.p.total : 0;
    const [bg, fg] =
      r >= 1
        ? ["#d9f2e1", "#0f6a33"]
        : r > 0
        ? ["#ffeac2", "#7d4a00"]
        : ["#ffd9d9", "#9d0f18"];
    x.beginPath();
    x.roundRect(left + ch.x, y + ch.row * (chipH + 3), ch.w, chipH, chipH / 2);
    x.fillStyle = bg;
    x.fill();
    x.fillStyle = fg;
    x.font = chipF;
    x.fillText(ch.t, left + ch.x + 5, y + ch.row * (chipH + 3) + chipH / 2 + 0.5);
  }
  y += chipsH;

  // Comment text
  x.fillStyle = th.ink;
  x.font = `400 ${fs}px ${fam}`;
  lines.forEach((l, i) => {
    x.fillText(l, left, y + lh * i + lh / 2);
  });
  y += bodyH;

  // Per-part green/red mark badges + detailed examiner notes
  if (preparedPartBlocks.length > 0) {
    y += 4;
    x.strokeStyle = th.edge;
    x.lineWidth = 0.8;
    x.beginPath();
    x.moveTo(left, y);
    x.lineTo(width - pad, y);
    x.stroke();
    y += 6;

    for (const blk of preparedPartBlocks) {
      const partLbl = formatPartLabel(blk.part.label);
      const headerRowH = Math.max(badgeH, detailFontSize * 1.35);
      x.font = partLabelFont;
      x.fillStyle = "#1d2433";
      x.textBaseline = "middle";
      x.fillText(partLbl, left, y + headerRowH / 2);

      let bx = left + Math.max(38, x.measureText(partLbl).width + 10);
      for (const b of blk.badges) {
        if (bx + b.w > width - pad) break;
        const by = y + (headerRowH - badgeH) / 2;
        x.beginPath();
        x.roundRect(bx, by, b.w, badgeH, badgeH / 2);
        x.fillStyle = b.earned ? "#1FA34A" : "#D7191C";
        x.fill();
        x.strokeStyle = "#ffffff";
        x.lineWidth = 1.1;
        x.stroke();

        x.font = badgeFont;
        x.fillStyle = "#ffffff";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(b.label, bx + b.w / 2, by + badgeH / 2 + 0.4);
        x.textAlign = "left";
        bx += b.w + 3;
      }

      y += headerRowH + 4;
      x.font = detailTextFont;
      x.fillStyle = "#2b303a";
      x.textBaseline = "middle";
      blk.noteLines.forEach((nl, i) => {
        x.fillText(nl, left, y + detailLineH * i + detailLineH / 2);
      });
      y += blk.noteLines.length * detailLineH + 8;
    }
  }

  // Dark footer for questions missing marks
  if (isMissingMarks && footerH > 0) {
    const fy = height - footerH;
    x.fillStyle = "#ffffff";
    x.font = footerFont;
    x.textBaseline = "middle";
    footerLines.forEach((fl, i) => {
      x.fillText(fl, left, fy + 8 + footerLineH * i + footerLineH / 2);
    });
  }

  return { dataUrl: c.toDataURL("image/png"), w: width, h: height };
}

/* ---------- 3pt grid ink-map free-space finder (from marking_studio.html) ---------- */
interface GridInkMap {
  gw: number;
  gh: number;
  sum: Int32Array;
}

function buildGridInkMap(bg: HTMLCanvasElement, ptW: number, ptH: number): GridInkMap {
  const k = bg.width / ptW;
  const gw = Math.ceil(ptW / 3);
  const gh = Math.ceil(ptH / 3);
  const ctx = bg.getContext("2d", { willReadFrequently: true });
  const g = new Uint8Array(gw * gh);
  if (ctx) {
    const d = ctx.getImageData(0, 0, bg.width, bg.height).data;
    for (let y = 0; y < bg.height; y++) {
      for (let x = 0; x < bg.width; x++) {
        const i = (y * bg.width + x) * 4;
        const r = d[i];
        const gg = d[i + 1];
        const b = d[i + 2];
        const lum = 0.299 * r + 0.587 * gg + 0.114 * b;
        const sat = Math.max(r, gg, b) - Math.min(r, gg, b);
        if (lum < 150 || (sat > 60 && lum < 225)) {
          const gx = Math.min(gw - 1, ((x / k / 3) | 0));
          const gy = Math.min(gh - 1, ((y / k / 3) | 0));
          g[gy * gw + gx] = 1;
        }
      }
    }
  }
  const sum = new Int32Array((gw + 1) * (gh + 1));
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      sum[(y + 1) * (gw + 1) + x + 1] =
        g[y * gw + x] +
        sum[y * (gw + 1) + x + 1] +
        sum[(y + 1) * (gw + 1) + x] -
        sum[y * (gw + 1) + x];
    }
  }
  return { gw, gh, sum };
}

function findFreeSpotOnGrid(
  map: GridInkMap,
  wPt: number,
  hPt: number,
  pw: number,
  ph: number,
  preferBottom = true
): { x: number; yTop: number; inkCount: number } | null {
  const { gw, gh, sum } = map;
  const cw = Math.ceil(wPt / 3);
  const ch = Math.ceil(hPt / 3);
  const minX = Math.ceil(44 / 3);
  const maxX = Math.floor((pw - 44 - wPt) / 3);
  const minY = Math.ceil(22 / 3);
  const maxY = Math.floor((ph - 44 - hPt) / 3);
  if (maxX < minX || maxY < minY) return null;

  let bestZero: { x: number; yTop: number; inkCount: number } | null = null;
  let bestFallback: { x: number; yTop: number; inkCount: number } | null = null;

  const yStart = preferBottom ? maxY : minY;
  const yEnd = preferBottom ? minY - 1 : maxY + 1;
  const yStep = preferBottom ? -1 : 1;

  for (let y = yStart; y !== yEnd; y += yStep) {
    if (y + ch > gh) continue;
    for (let x = maxX; x >= minX; x -= 2) {
      if (x + cw > gw) continue;
      const n =
        sum[(y + ch) * (gw + 1) + x + cw] -
        sum[y * (gw + 1) + x + cw] -
        sum[(y + ch) * (gw + 1) + x] +
        sum[y * (gw + 1) + x];
      if (n === 0) {
        bestZero = { x: x * 3, yTop: y * 3, inkCount: 0 };
        return bestZero;
      }
      if (!bestFallback || n < bestFallback.inkCount) {
        bestFallback = { x: x * 3, yTop: y * 3, inkCount: n };
      }
    }
  }
  return bestFallback;
}

export async function annotateMarkedPaperPdf(params: {
  sourceBytes: Uint8Array;
  sourceMime: string;
  reportData: Record<string, any> | null;
  marks: number;
  total: number;
  grade: string;
  teacherFeedback?: string | null;
  stampConfig?: StampConfig | null;
  paperId?: string | null;
  studentName?: string | null;
  candidateNumber?: string | null;
  assignmentTitle?: string | null;
  subjectCode?: string | null;
}): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const {
    sourceBytes,
    sourceMime,
    reportData,
    marks,
    total,
    grade,
    stampConfig,
    paperId,
    studentName,
    candidateNumber,
    assignmentTitle,
    subjectCode,
  } = params;

  const cfg = stampConfig || DEFAULT_STAMP_CONFIG;
  await ensureAnnotationFontsLoaded();

  let pdf: Awaited<ReturnType<typeof PDFDocument.load>>;
  if (sourceMime === "application/pdf") {
    pdf = await PDFDocument.load(sourceBytes);
  } else {
    pdf = await PDFDocument.create();
    const img =
      sourceMime === "image/png"
        ? await pdf.embedPng(sourceBytes)
        : await pdf.embedJpg(sourceBytes);
    const page = pdf.addPage([595.28, 841.89]);
    const scale = Math.min(595.28 / img.width, 841.89 / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    page.drawImage(img, {
      x: (595.28 - w) / 2,
      y: (841.89 - h) / 2,
      width: w,
      height: h,
    });
  }

  const pages = pdf.getPages();
  const rawQuestions: any[] = Array.isArray(reportData?.questions)
    ? reportData.questions
    : [];
  const questions = rawQuestions.map((q, idx) => normalizeQuestion(q, idx));

  if (pages.length > 0 && questions.length > 0) {
    let pdfjsDoc: any = null;
    if (sourceMime === "application/pdf") {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        pdfjsDoc = await pdfjs.getDocument({ data: sourceBytes.slice() }).promise;
      } catch {
        pdfjsDoc = null;
      }
    }

    // Detect which page each question starts on via PDF text layer (when available)
    const detectedPageForQ = new Map<number, number>();
    let page1LooksLikeCover = false;
    if (pdfjsDoc) {
      for (let p = 1; p <= pages.length; p++) {
        try {
          const pdfPage = await pdfjsDoc.getPage(p);
          const tc = await pdfPage.getTextContent();
          const joined = (tc.items || [])
            .map((it: any) => String(it?.str || ""))
            .join("\n");
          if (p === 1) {
            const hasCoverHints =
              /centre\s*number|candidate\s*number|instructions|total\s*marks\s*for\s*this\s*paper/i.test(
                joined
              );
            const hasQ1 = /(?:^|\n)\s*(?:Question\s*)?1\s*[:.)]/i.test(joined);
            if (hasCoverHints && !hasQ1) {
              page1LooksLikeCover = true;
            }
          }
          const matches = joined.matchAll(/(?:^|\n)\s*(?:Question\s+)?(\d{1,2})\s*[:.)]/gi);
          for (const m of matches) {
            const qn = parseInt(m[1], 10);
            if (qn >= 1 && qn <= 30 && !detectedPageForQ.has(qn)) {
              detectedPageForQ.set(qn, p);
            }
          }
        } catch {
          // Ignore text extraction failure on scanned pages
        }
      }
    }

    const firstQuestionPage =
      page1LooksLikeCover && pages.length > 1 ? 2 : 1;
    const availablePages = pages.length - firstQuestionPage + 1;

    const inkMapCache = new Map<number, GridInkMap>();
    const getInkMapForPage = async (pageNum: number, pw: number, ph: number) => {
      if (inkMapCache.has(pageNum)) return inkMapCache.get(pageNum)!;
      if (!pdfjsDoc) return null;
      try {
        const pdfPage = await pdfjsDoc.getPage(pageNum);
        const baseView = pdfPage.getViewport({ scale: 1 });
        const vp = pdfPage.getViewport({ scale: 620 / baseView.width });
        const scanCanvas = document.createElement("canvas");
        scanCanvas.width = Math.round(vp.width);
        scanCanvas.height = Math.round(vp.height);
        const scanCtx = scanCanvas.getContext("2d", { willReadFrequently: true });
        if (!scanCtx) return null;
        await pdfPage.render({ canvasContext: scanCtx, viewport: vp }).promise;
        const map = buildGridInkMap(scanCanvas, pw, ph);
        inkMapCache.set(pageNum, map);
        return map;
      } catch {
        return null;
      }
    };

    // Map each question to its last scanned page (1-based) so its annotation page is inserted directly after it
    const pageBuckets = new Map<number, NormalizedQuestion[]>();
    const originalPageCount = pages.length;
    questions.forEach((q, idx) => {
      const qNum = parseInt(q.qLabel.replace(/\D/g, ""), 10) || idx + 1;
      let targetPage = firstQuestionPage;
      if (q.pageHint && q.pageHint >= 1) {
        targetPage = Math.min(Math.max(1, q.pageHint), originalPageCount);
      } else if (detectedPageForQ.has(qNum)) {
        targetPage = Math.min(Math.max(1, detectedPageForQ.get(qNum)!), originalPageCount);
      } else {
        targetPage = Math.min(
          originalPageCount,
          firstQuestionPage + Math.floor((idx * availablePages) / Math.max(1, questions.length))
        );
      }
      const list = pageBuckets.get(targetPage) || [];
      list.push(q);
      pageBuckets.set(targetPage, list);
    });

    // Place the Examiner Notes annotation card in a dedicated right-hand sidebar column
    // directly beside each question's scanned page (without overlapping student work).
    const sidebarFontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const sidebarFontReg = await pdf.embedFont(StandardFonts.Helvetica);

    for (const [origPageNum, items] of pageBuckets.entries()) {
      const page = pages[origPageNum - 1];
      if (!page) continue;

      const { width: pw, height: ph } = page.getSize();
      const sidebarW = Math.max(310, Math.round(pw * 0.48));
      const newW = pw + sidebarW;

      // Expand MediaBox & CropBox to the right so the original student page stays untouched on [0..pw]
      page.setMediaBox(0, 0, newW, ph);
      page.setCropBox(0, 0, newW, ph);

      // Clean soft sidebar background + crisp vertical divider at x = pw
      page.drawRectangle({
        x: pw,
        y: 0,
        width: sidebarW,
        height: ph,
        color: rgb(0.976, 0.984, 0.992),
      });
      page.drawLine({
        start: { x: pw, y: 0 },
        end: { x: pw, y: ph },
        thickness: 1.8,
        color: rgb(0.15, 0.22, 0.36),
      });

      // Sidebar header ("MARKWISE FEEDBACK")
      const sbPad = 12;
      const headerTopY = ph - 22;
      page.drawText("MARKWISE FEEDBACK", {
        x: pw + sbPad,
        y: headerTopY,
        size: 10.5,
        font: sidebarFontBold,
        color: rgb(0.11, 0.16, 0.28),
      });
      page.drawText("Question-by-question mark scheme review", {
        x: pw + sbPad,
        y: headerTopY - 12,
        size: 7.8,
        font: sidebarFontReg,
        color: rgb(0.42, 0.47, 0.56),
      });
      const dividerY = headerTopY - 21;
      page.drawLine({
        start: { x: pw + sbPad, y: dividerY },
        end: { x: newW - sbPad, y: dividerY },
        thickness: 0.75,
        color: rgb(0.82, 0.86, 0.91),
      });

      // Sort items in ascending question order (Q1, Q2...)
      const orderedItems = [...items].sort((a, b) => {
        const na = parseInt(a.qLabel.replace(/\D/g, ""), 10) || 0;
        const nb = parseInt(b.qLabel.replace(/\D/g, ""), 10) || 0;
        return na - nb;
      });

      const cardWidthPt = sidebarW - sbPad * 2;
      const availSidebarH = dividerY - 22;
      const gapBetweenCards = 10;

      // Render cards at high DPI (3.5x) using the installed handwritten font
      const sidebarCfg: StampConfig = {
        ...cfg,
        commentFont: cfg.commentFont || "hand",
        commentFontSize: Math.max(10.2, Math.min(11.4, cfg.commentFontSize || 10.6)),
      };

      const renderedCards = orderedItems
        .map((q) => renderQuestionCardPng(q, sidebarCfg, cardWidthPt, 3.5))
        .filter((c) => Boolean(c.dataUrl) && c.h > 0);

      if (renderedCards.length === 0) continue;

      const totalCardsH =
        renderedCards.reduce((sum, c) => sum + c.h, 0) +
        gapBetweenCards * Math.max(0, renderedCards.length - 1);
      const fitScale = totalCardsH > availSidebarH ? availSidebarH / totalCardsH : 1;

      let cursorTopY = dividerY - 10;
      for (const card of renderedCards) {
        const overlayImg = await pdf.embedPng(card.dataUrl);
        const drawW = card.w * fitScale;
        const drawH = card.h * fitScale;
        const drawX = pw + sbPad + (cardWidthPt - drawW) / 2;
        const drawY = cursorTopY - drawH;

        page.drawImage(overlayImg, {
          x: drawX,
          y: Math.max(10, drawY),
          width: drawW,
          height: drawH,
          opacity: 1,
        });
        cursorTopY = drawY - gapBetweenCards * fitScale;
      }
    }
  }

  // Append worked-solution images at the END of the PDF for questions where student did not earn full marks
  const resolvedPaperId =
    paperId ||
    reportData?.paper_id ||
    reportData?.paper?.id ||
    (reportData?.subject_code && reportData?.session && reportData?.year
      ? `${String(reportData.subject_code).toUpperCase()}_${String(reportData.paper_number || 1).padStart(2, "0")}_${String(reportData.session).slice(0, 3)}${reportData.year}`
      : null);

  if (resolvedPaperId && questions.length > 0) {
    const missedQuestions = questions
      .filter((q) => q.total > 0 && q.awarded < q.total)
      .sort((a, b) => {
        const na = parseInt(a.qLabel.replace(/\D/g, ""), 10) || 0;
        const nb = parseInt(b.qLabel.replace(/\D/g, ""), 10) || 0;
        return na - nb;
      });

    if (missedQuestions.length > 0) {
      const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

      for (const mq of missedQuestions) {
        const qNum = parseInt(mq.qLabel.replace(/\D/g, ""), 10);
        if (!qNum || Number.isNaN(qNum)) continue;
        try {
          const imgRes = await fetch(
            `/api/reports/solution-images?paper_id=${encodeURIComponent(String(resolvedPaperId))}&q=${qNum}`
          );
          if (!imgRes.ok) continue;
          const imgMime = imgRes.headers.get("content-type") || "image/jpeg";
          const imgBuf = new Uint8Array(await imgRes.arrayBuffer());
          const embedded = imgMime.includes("png")
            ? await pdf.embedPng(imgBuf)
            : await pdf.embedJpg(imgBuf);

          const pageW = 595.28;
          const margin = 24;
          const headerH = 34;
          const drawW = pageW - margin * 2;
          const drawH = (embedded.height / embedded.width) * drawW;
          const pageH = Math.max(841.89, drawH + headerH + margin * 2);

          const solPage = pdf.addPage([pageW, pageH]);

          solPage.drawRectangle({
            x: 0,
            y: pageH - headerH,
            width: pageW,
            height: headerH,
            color: rgb(0.149, 0.098, 0.18), // Eclipse Plum #26192e
          });
          solPage.drawText(
            `Worked Solution — Question ${qNum}  (Your Score: ${mq.awarded} / ${mq.total})`,
            {
              x: margin,
              y: pageH - 22,
              size: 11,
              font: fontBold,
              color: rgb(1, 1, 1),
            }
          );
          solPage.drawImage(embedded, {
            x: margin,
            y: pageH - headerH - margin / 2 - drawH,
            width: drawW,
            height: drawH,
          });
        } catch {
          // Skip if image fetch/embed fails
        }
      }
    }
  }

  // Append ReportLab "Detailed Senior Examiner Audit & Transcriptions" + "Pedagogical Insights & Targeted Revision Roadmap" after Worked Solutions
  if (reportData && rawQuestions.length > 0) {
    try {
      const appRes = await fetch("/api/reports/audit-appendix-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report: reportData }),
      });
      if (appRes.ok) {
        const appBytes = new Uint8Array(await appRes.arrayBuffer());
        const appPdf = await PDFDocument.load(appBytes);
        const copiedPages = await pdf.copyPages(appPdf, appPdf.getPageIndices());
        copiedPages.forEach((p) => pdf.addPage(p));
      }
    } catch {
      // Skip audit/insights appendix if backend call fails
    }
  }

  // Prepend Cover / Summary Page (Page 1): Header + Stamper + Candidate Table + Revision Order Chart (white bg)
  if (typeof document !== "undefined") {
    try {
      const coverW = 595.28;
      const coverH = 841.89;
      const margin = 34;
      const coverPage = pdf.insertPage(0, [coverW, coverH]);
      const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

      // White background
      coverPage.drawRectangle({
        x: 0,
        y: 0,
        width: coverW,
        height: coverH,
        color: rgb(1, 1, 1),
      });

      // Top-left title
      coverPage.drawText("MarkWise Examiner Studio", {
        x: margin,
        y: coverH - 52,
        size: 18,
        font: fontBold,
        color: rgb(0.11, 0.165, 0.278),
      });
      coverPage.drawText("EXAMINATION DIAGNOSTIC REPORT", {
        x: margin,
        y: coverH - 70,
        size: 9,
        font: fontBold,
        color: rgb(0.35, 0.42, 0.53),
      });

      // Candidate Info Table (handwritten font via 2x DPI canvas)
      const cName = String(studentName || reportData?.student_name || "Candidate");
      const cNum = String(candidateNumber || reportData?.candidate_number || "—");
      const sCode = String(subjectCode || reportData?.subject_code || "WST01").toUpperCase();
      const aTitle = String(assignmentTitle || reportData?.paper_title || "Examination Paper");
      const pct = total > 0 ? ((marks / total) * 100).toFixed(1) : "0.0";

      // Extract Session / Date from graded exam metadata, paperId, or assignmentTitle (e.g. "May / June 2025")
      const extractSessionStr = (): string => {
        if (reportData?.session && reportData?.year) {
          return `${reportData.session} ${reportData.year}`;
        }
        const sources = [
          String(aTitle || ""),
          String(resolvedPaperId || ""),
          String(reportData?.paper_info?.session || ""),
        ];
        for (const src of sources) {
          const m = src.match(
            /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?:\s*\/\s*june?)?|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?(?:\s*\/\s*nov(?:ember)?)?|nov(?:ember)?|dec(?:ember)?)\s*[-_/]?\s*(20\d{2})\b/i
          );
          if (m) {
            const rawMo = m[1].replace(/\s*\/\s*/g, " / ");
            const mo = rawMo
              .split(" / ")
              .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
              .join(" / ");
            return `${mo} ${m[2]}`;
          }
          // Compact paperId format like _May2025 or _MayJun2025
          const compact = src.match(/_(Jan|Feb|Mar|Apr|MayJun|May|Jun|Jul|Aug|Sep|OctNov|Oct|Nov|Dec)(20\d{2})/i);
          if (compact) {
            const tag = compact[1].toLowerCase();
            const label =
              tag === "mayjun"
                ? "May / June"
                : tag === "octnov"
                ? "Oct / Nov"
                : compact[1].charAt(0).toUpperCase() + compact[1].slice(1).toLowerCase();
            return `${label} ${compact[2]}`;
          }
        }
        return "Examination Series";
      };

      // Subject / Unit: ONLY code and subject name (strip exam session / test suffix)
      const rawSubjectName = String(
        reportData?.subject_name ||
          reportData?.subject ||
          reportData?.paper_info?.subject ||
          aTitle
            .replace(
              /\s*\([^)]*(?:20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|paper|series)[^)]*\).*/i,
              ""
            )
            .trim()
      ).trim();
      const subjectDisplay =
        rawSubjectName && !rawSubjectName.toUpperCase().startsWith(sCode)
          ? `${sCode} · ${rawSubjectName}`
          : rawSubjectName || sCode;

      const sessStr = extractSessionStr();
      const auditedOn = new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

      const tableTop = coverH - 96;
      const tableW = coverW - margin * 2;
      const rowH = 28;
      const tableRows = [
        ["Candidate Name:", cName, "Total Score:", `${marks} / ${total} (${pct}%)`],
        ["Candidate No:", cNum, "Subject / Unit:", subjectDisplay],
        ["Session / Date:", sessStr, "Audited On:", auditedOn],
      ];

      const handFont = "'Patrick Hand', 'Kalam', 'Segoe Print', 'Comic Sans MS', cursive";
      const tDpi = 2;
      const tCanvas = document.createElement("canvas");
      tCanvas.width = tableW * tDpi;
      tCanvas.height = (tableRows.length * rowH + 2) * tDpi;
      const tCtx = tCanvas.getContext("2d");
      if (tCtx) {
        tCtx.scale(tDpi, tDpi);
        const colW = [114, 150, 102, tableW - 114 - 150 - 102];
        tableRows.forEach((r, rIdx) => {
          const y = rIdx * rowH + 1;
          let x = 1;
          r.forEach((cell, cIdx) => {
            const w = colW[cIdx] - (cIdx === 3 ? 2 : 0);
            const isLabel = cIdx === 0 || cIdx === 2;
            tCtx.fillStyle = isLabel ? "#f5f8fd" : "#ffffff";
            tCtx.fillRect(x, y, w, rowH);
            tCtx.strokeStyle = "#cbd5e1";
            tCtx.lineWidth = 1;
            tCtx.strokeRect(x, y, w, rowH);
            tCtx.fillStyle = "#1c2a47";

            // Auto-fit font size so text is never clipped horizontally
            const textStr = String(cell);
            let fSize = isLabel ? 11.2 : 12;
            const fWeight = isLabel ? "700" : "500";
            const maxTextW = w - 14;
            tCtx.font = `${fWeight} ${fSize}px ${handFont}`;
            while (tCtx.measureText(textStr).width > maxTextW && fSize > 8.5) {
              fSize -= 0.5;
              tCtx.font = `${fWeight} ${fSize}px ${handFont}`;
            }
            tCtx.fillText(textStr, x + 7, y + 18);
            x += w;
          });
        });
        const tImg = await pdf.embedPng(tCanvas.toDataURL("image/png"));
        const tH = tableRows.length * rowH + 2;
        coverPage.drawImage(tImg, {
          x: margin,
          y: tableTop - tH,
          width: tableW,
          height: tH,
        });
      }

      // 3rd Chart ("Revision order") on clean WHITE background with hand-drawn hatch & wobble
      if (questions.length > 0) {
        const dbSyllabusMaps = await fetchSyllabusLookupMaps(sCode);
        const chartItems = questions
          .map((q, idx) => {
            const rawQ = rawQuestions[idx] || {};
            const rawTopic =
              rawQ.chapter_title ||
              rawQ.topic ||
              rawQ.topic_tag ||
              "";
            const topic = resolveSyllabusTopicName(String(rawTopic), sCode, dbSyllabusMaps);
            const pctVal = q.total > 0 ? Math.round((q.awarded / q.total) * 100) : 0;
            return {
              label: topic ? `${q.qLabel} · ${String(topic)}` : q.qLabel,
              awarded: q.awarded,
              total: q.total,
              pct: pctVal,
            };
          })
          .sort((a, b) => a.pct - b.pct); // Weakest first!

        const dpi = 2;
        const cw = 528;
        const labelW = 192;
        const barX = labelW + 16;
        const barMaxW = 196;
        const topPad = 72;

        // Pre-measure word-wrapped label lines so NO word is split or cut off
        const measureCanvas = document.createElement("canvas");
        const mCtx = measureCanvas.getContext("2d");
        const wrapLabel = (text: string, maxW: number): string[] => {
          if (!mCtx) return [text];
          mCtx.font = `600 11px ${handFont}`;
          const words = text.split(/\s+/).filter(Boolean);
          const lines: string[] = [];
          let cur = "";
          for (const w of words) {
            const candidate = cur ? `${cur} ${w}` : w;
            if (mCtx.measureText(candidate).width <= maxW) {
              cur = candidate;
            } else {
              if (cur) lines.push(cur);
              cur = w;
            }
          }
          if (cur) lines.push(cur);
          return lines.length > 0 ? lines : [text];
        };

        const preparedItems = chartItems.map((it) => {
          const lines = wrapLabel(it.label, labelW - 18);
          const rowHItem = Math.max(44, lines.length * 14 + 16);
          return { ...it, lines, rowH: rowHItem };
        });

        const totalRowsH = preparedItems.reduce((acc, it) => acc + it.rowH, 0);
        const ch = Math.max(260, topPad + totalRowsH + 22);
        const canvas = document.createElement("canvas");
        canvas.width = cw * dpi;
        canvas.height = ch * dpi;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.scale(dpi, dpi);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, ch);

          // Hand-drawn style border helper
          const drawWobbleRect = (x: number, y: number, w: number, h: number, stroke: string, lw = 1.2) => {
            ctx.beginPath();
            ctx.moveTo(x, y + 0.4);
            ctx.lineTo(x + w * 0.5, y - 0.4);
            ctx.lineTo(x + w, y + 0.3);
            ctx.lineTo(x + w - 0.3, y + h * 0.5);
            ctx.lineTo(x + w, y + h - 0.3);
            ctx.lineTo(x + w * 0.5, y + h + 0.4);
            ctx.lineTo(x, y + h - 0.3);
            ctx.lineTo(x + 0.3, y + h * 0.5);
            ctx.closePath();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lw;
            ctx.stroke();
          };

          drawWobbleRect(1.5, 1.5, cw - 3, ch - 3, "#cbd5e1", 1.3);

          // Legend
          const drawDot = (x: number, y: number, col: string, txt: string) => {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#1c2a47";
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.fillStyle = "#5a6a88";
            ctx.font = `600 11.5px ${handFont}`;
            ctx.fillText(txt, x + 9, y + 4);
          };
          drawDot(18, 20, "#2e9b55", "85% and above");
          drawDot(130, 20, "#ee8a1d", "50% to 84%");
          drawDot(225, 20, "#dd4242", "below 50%");

          ctx.fillStyle = "#1c2a47";
          ctx.font = `italic 12px ${handFont}`;
          ctx.fillText("Weakest first, so the top of the list is where revision pays off most.", 14, 44);

          const guides = [0, 50, 85, 100];

          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 1;
          guides.forEach((g) => {
            const gx = barX + (g / 100) * barMaxW;
            ctx.beginPath();
            ctx.moveTo(gx, topPad - 10);
            ctx.lineTo(gx + 0.6, ch - 14);
            ctx.stroke();
            ctx.fillStyle = "#5a6a88";
            ctx.font = `600 10.5px ${handFont}`;
            ctx.fillText(`${g}%`, gx - 8, topPad - 15);
          });
          ctx.restore();

          let curY = topPad;
          preparedItems.forEach((it) => {
            const ry = curY;
            curY += it.rowH;

            ctx.fillStyle = "#1c2a47";
            ctx.font = `600 11px ${handFont}`;
            const lineStartY = ry + (it.lines.length === 1 ? 21 : 14);
            it.lines.forEach((ln, lIdx) => {
              ctx.fillText(ln, 14, lineStartY + lIdx * 13.5);
            });

            const barColor =
              it.pct >= 85 ? "#2e9b55" : it.pct >= 50 ? "#ee8a1d" : "#dd4242";
            const statusText =
              it.pct === 100 ? "full marks" : it.pct >= 50 ? "strong" : "needs revision";
            const bw = Math.max(6, (it.pct / 100) * barMaxW);

            // Soft fill + hand-drawn diagonal hatch strokes
            ctx.save();
            ctx.beginPath();
            ctx.rect(barX, ry + 6, bw, 21);
            ctx.clip();
            ctx.fillStyle = barColor;
            ctx.globalAlpha = 0.22;
            ctx.fillRect(barX, ry + 6, bw, 21);
            ctx.globalAlpha = 0.92;
            ctx.strokeStyle = barColor;
            ctx.lineWidth = 2.2;
            for (let hx = barX - 24; hx < barX + bw + 24; hx += 6) {
              ctx.beginPath();
              ctx.moveTo(hx, ry + 28);
              ctx.lineTo(hx + 18, ry + 5);
              ctx.stroke();
            }
            ctx.restore();

            drawWobbleRect(barX, ry + 6, bw, 21, barColor, 1.3);

            // Right score text
            const rx = barX + bw + 9;
            ctx.fillStyle = "#1c2a47";
            ctx.font = `700 12px ${handFont}`;
            ctx.fillText(`${it.awarded}/${it.total} · ${it.pct}%`, rx, ry + 17);
            ctx.fillStyle = "#5a6a88";
            ctx.font = `500 10.5px ${handFont}`;
            ctx.fillText(statusText, rx, ry + 30);
          });

          const chartPng = canvas.toDataURL("image/png");
          const chartImg = await pdf.embedPng(chartPng);
          const totalAvailH = tableTop - tableRows.length * rowH - 42;
          const chartMaxH = totalAvailH * 0.62;
          const cScale = Math.min((coverW - margin * 2) / chartImg.width, chartMaxH / chartImg.height, 1);
          const drawCW = chartImg.width * cScale;
          const drawCH = chartImg.height * cScale;
          const chartBottomY = tableTop - tableRows.length * rowH - 22 - drawCH;
          coverPage.drawImage(chartImg, {
            x: margin,
            y: chartBottomY,
            width: drawCW,
            height: drawCH,
          });

          // Render 3-Column Error Category Table directly below the graph in the same handwritten/rounded style
          const blankRefs: string[] = [];
          const wrongProcRefs: string[] = [];
          const sillyRefs: string[] = [];

          questions.forEach((q, idx) => {
            const qNum = parseInt(q.qLabel.replace(/\D/g, ""), 10) || idx + 1;
            for (const p of q.parts) {
              if (p.total <= 0 || p.awarded >= p.total) continue;
              const ref = `Q${qNum}${formatPartLabel(p.label)}`;
              const ansLow = (p.studentAnswer || "").toLowerCase();
              const workLow = (p.workingSummary || "").toLowerCase();
              const mps = p.markPoints || [];
              const allBlankReasons =
                mps.length > 0 &&
                mps.every((mp) => !mp.awarded && /no\s+handwritten\s+work|not\s+attempted/i.test(mp.reason));
              const isBlank =
                p.awarded === 0 &&
                (allBlankReasons ||
                  ((ansLow === "" || ansLow === "not attempted" || ansLow === "none" || ansLow === "blank") &&
                    (workLow === "" || workLow.includes("no handwritten work") || workLow.includes("not attempted"))));

              if (isBlank) {
                blankRefs.push(ref);
              } else {
                const lostMethod = mps.some((mp) => !mp.awarded && /^(d?m|ddm)/i.test(mp.code));
                const fbLow = `${p.feedback || ""} ${mps.map((m) => m.reason).join(" ")}`.toLowerCase();
                const looksWrongProc =
                  lostMethod ||
                  (p.awarded === 0 && /incorrect formula|wrong method|should be used|invalid method/i.test(fbLow));
                if (looksWrongProc) {
                  wrongProcRefs.push(ref);
                } else {
                  sillyRefs.push(ref);
                }
              }
            }
          });

          const tScale = 2;
          const tblW = 550;
          const colW = tblW / 3;
          const tblCols = [
            {
              title: "Blank Questions",
              dot: "#64748b",
              count: blankRefs.length,
              items: blankRefs,
              tint: "#f8fafc",
            },
            {
              title: "Wrong Procedure",
              dot: "#ef4444",
              count: wrongProcRefs.length,
              items: wrongProcRefs,
              tint: "#fff5f5",
            },
            {
              title: "Silly Mistakes",
              dot: "#f59e0b",
              count: sillyRefs.length,
              items: sillyRefs,
              tint: "#fffbeb",
            },
          ];

          const mCan = document.createElement("canvas");
          const mCtx = mCan.getContext("2d");
          if (mCtx) {
            mCtx.font = `600 11.5px ${handFont}`;
            const colLines = tblCols.map((c) =>
              c.items.length > 0 ? wrapLines(mCtx, c.items.join(", "), colW - 22) : ["None"]
            );
            const maxLines = Math.max(1, ...colLines.map((l) => l.length));
            const hdrH = 34;
            const bodyPad = 14;
            const lineStep = 16;
            const tblH = Math.max(82, hdrH + bodyPad + maxLines * lineStep + 10);

            const tCan = document.createElement("canvas");
            tCan.width = Math.ceil(tblW * tScale);
            tCan.height = Math.ceil(tblH * tScale);
            const tCtx = tCan.getContext("2d");
            if (tCtx) {
              tCtx.scale(tScale, tScale);

              // Outer rounded card matching the graph above
              tCtx.fillStyle = "#ffffff";
              tCtx.strokeStyle = "#cbd5e1";
              tCtx.lineWidth = 1.2;
              tCtx.beginPath();
              tCtx.roundRect(1, 1, tblW - 2, tblH - 2, 10);
              tCtx.fill();
              tCtx.stroke();

              // Draw 3 columns
              tblCols.forEach((col, ci) => {
                const cx = ci * colW;

                // Subtle header tint clipped inside top corners
                tCtx.save();
                tCtx.beginPath();
                tCtx.roundRect(1, 1, tblW - 2, tblH - 2, 10);
                tCtx.clip();
                tCtx.fillStyle = col.tint;
                tCtx.fillRect(cx, 0, colW, hdrH);
                tCtx.restore();

                // Vertical column divider
                if (ci > 0) {
                  tCtx.strokeStyle = "#e2e8f0";
                  tCtx.lineWidth = 1;
                  tCtx.beginPath();
                  tCtx.moveTo(cx, 4);
                  tCtx.lineTo(cx, tblH - 4);
                  tCtx.stroke();
                }

                // Dot + Column title + count
                tCtx.fillStyle = col.dot;
                tCtx.beginPath();
                tCtx.arc(cx + 15, hdrH / 2, 4.5, 0, Math.PI * 2);
                tCtx.fill();

                tCtx.fillStyle = "#1c2a47";
                tCtx.font = `700 12px ${handFont}`;
                tCtx.textBaseline = "middle";
                tCtx.fillText(`${col.title} (${col.count})`, cx + 25, hdrH / 2 + 0.5);

                // Horizontal header divider
                tCtx.strokeStyle = "#e2e8f0";
                tCtx.lineWidth = 1;
                tCtx.beginPath();
                tCtx.moveTo(cx + 4, hdrH);
                tCtx.lineTo(cx + colW - 4, hdrH);
                tCtx.stroke();

                // Question/part list under each category
                tCtx.fillStyle = col.items.length > 0 ? "#1c2a47" : "#94a3b8";
                tCtx.font = `600 11.5px ${handFont}`;
                tCtx.textBaseline = "top";
                colLines[ci].forEach((ln, li) => {
                  tCtx.fillText(ln, cx + 11, hdrH + 10 + li * lineStep);
                });
              });

              const tblPng = tCan.toDataURL("image/png");
              const tblImg = await pdf.embedPng(tblPng);
              const remH = Math.max(60, chartBottomY - margin - 12);
              const sT = Math.min((coverW - margin * 2) / tblImg.width, remH / tblImg.height, 1);
              const drawTW = tblImg.width * sT;
              const drawTH = tblImg.height * sT;
              coverPage.drawImage(tblImg, {
                x: margin,
                y: chartBottomY - 12 - drawTH,
                width: drawTW,
                height: drawTH,
              });
            }
          }
        }
      }
    } catch {
      // If cover page fails, continue with stamped PDF
    }
  }

  const outBytes = await pdf.save();
  if (cfg.enabled !== false && typeof document !== "undefined") {
    return await applyStampToPdfBytes(outBytes, cfg, { marks, total, grade }, 1);
  }
  return outBytes;
}
