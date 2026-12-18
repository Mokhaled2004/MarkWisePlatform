import {
  StampConfig,
  DEFAULT_STAMP_CONFIG,
  CommentTheme,
  CommentFont,
  renderStampPng,
  applyStampToPdfBytes,
} from "@/lib/stamper";
import { fetchSyllabusLookupMaps, resolveSyllabusTopicName } from "@/lib/syllabus-lookup";
import { analyzeBehaviourFromQuestions } from "@/lib/behaviour-diagnosis";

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
    markRows: Array<{
      badge: { label: string; earned: boolean; w: number };
      firstLine: string;
      restLines: string[];
      rowH: number;
    }>;
    noteLines: string[];
    blockH: number;
  }> = [];

  const splitMarkExplanations = (
    rawNote: string,
    partBadges: Array<{ label: string; earned: boolean; w: number }>
  ): Array<{ label: string; earned: boolean; text: string }> | null => {
    if (!rawNote.trim()) return null;
    const markerRe = /(?:^|\s)((?:dd?|d)?[MAB]\d+(?:\s*(?:ft|cao|cso|oe|isw|bod|indep|dep|\*))?)\s*[-–—:]\s*/gi;
    const matches = Array.from(rawNote.matchAll(markerRe));
    if (matches.length === 0) return null;

    const out: Array<{ label: string; earned: boolean; text: string }> = [];
    for (let i = 0; i < matches.length; i++) {
      const mItem = matches[i];
      const code = mItem[1].replace(/\s+/g, "");
      const start = (mItem.index ?? 0) + mItem[0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawNote.length) : rawNote.length;
      const body = rawNote.slice(start, end).trim();
      const matchedBadge = partBadges[i];
      const inferredEarned = !/0(?:\D|$)/.test(code);
      out.push({
        label: matchedBadge?.label || code,
        earned: matchedBadge ? matchedBadge.earned : inferredEarned,
        text: body,
      });
    }
    return out.length > 0 ? out : null;
  };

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
      const parsedRows = splitMarkExplanations(noteText, badges);

      if (parsedRows) {
        const markRows: Array<{
          badge: { label: string; earned: boolean; w: number };
          firstLine: string;
          restLines: string[];
          rowH: number;
        }> = [];
        let rowsH = 0;
        for (const entry of parsedRows) {
          m.font = badgeFont;
          const bw = Math.max(badgeH + 4, m.measureText(entry.label).width + 10);
          const badgeObj = { label: entry.label, earned: entry.earned, w: bw };
          m.font = detailTextFont;
          const availW = Math.max(60, width - pad * 2 - 10 - (bw + 7));
          const wrapped = entry.text ? wrapLines(m, entry.text, availW) : [""];
          const firstLine = wrapped[0] || "";
          const restLines = wrapped.slice(1);
          const firstLineH = Math.max(badgeH + 2, detailLineH);
          const rowH = firstLineH + restLines.length * detailLineH + 4;
          markRows.push({ badge: badgeObj, firstLine, restLines, rowH });
          rowsH += rowH;
        }
        const headerRowH = detailFontSize * 1.35 + 3;
        const blockH = headerRowH + rowsH + 6;
        preparedPartBlocks.push({ part: p, badges: [], markRows, noteLines: [], blockH });
        partsDetailTotalH += blockH;
      } else {
        m.font = detailTextFont;
        const noteLines = noteText ? wrapLines(m, noteText, width - pad * 2 - 10) : [];
        const headerRowH = Math.max(badgeH, detailFontSize * 1.35) + 4;
        const blockH = headerRowH + noteLines.length * detailLineH + 8;
        preparedPartBlocks.push({ part: p, badges, markRows: [], noteLines, blockH });
        partsDetailTotalH += blockH;
      }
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
      if (blk.markRows.length > 0) {
        const headerRowH = detailFontSize * 1.35;
        x.font = partLabelFont;
        x.fillStyle = "#1d2433";
        x.textBaseline = "middle";
        x.fillText(partLbl, left, y + headerRowH / 2);
        y += headerRowH + 3;

        for (const mr of blk.markRows) {
          const firstLineH = Math.max(badgeH + 2, detailLineH);
          const by = y + (firstLineH - badgeH) / 2;
          x.beginPath();
          x.roundRect(left, by, mr.badge.w, badgeH, badgeH / 2);
          x.fillStyle = mr.badge.earned ? "#1FA34A" : "#D7191C";
          x.fill();
          x.strokeStyle = "#ffffff";
          x.lineWidth = 1.1;
          x.stroke();

          x.font = badgeFont;
          x.fillStyle = "#ffffff";
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.fillText(mr.badge.label, left + mr.badge.w / 2, by + badgeH / 2 + 0.4);
          x.textAlign = "left";

          const textX = left + mr.badge.w + 7;
          x.font = detailTextFont;
          x.fillStyle = "#2b303a";
          x.textBaseline = "middle";
          if (mr.firstLine) {
            x.fillText(mr.firstLine, textX, y + firstLineH / 2);
          }
          mr.restLines.forEach((rl, i) => {
            x.fillText(rl, textX, y + firstLineH + detailLineH * i + detailLineH / 2);
          });
          y += mr.rowH;
        }
        y += 6;
      } else {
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

function buildMarkedPdfCacheKey(params: {
  reportData: Record<string, any> | null;
  marks: number;
  total: number;
  grade: string;
  teacherFeedback?: string | null;
  studentName?: string | null;
  assignmentTitle?: string | null;
}): string | null {
  const subId = String(
    params.reportData?.submission_id || params.reportData?.report_id || ""
  )
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
  if (!subId) return null;
  const sig = `v2|${params.marks}|${params.total}|${params.grade}|${params.teacherFeedback || ""}|${params.studentName || ""}|${params.assignmentTitle || ""}`;
  let h = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${subId}_${(h >>> 0).toString(16)}`;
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
  const cacheKey = buildMarkedPdfCacheKey(params);
  const authHeaders: Record<string, string> = {};
  if (typeof window !== "undefined") {
    const tok = window.localStorage.getItem("access_token");
    if (tok) authHeaders["Authorization"] = `Bearer ${tok}`;
    if (cacheKey) {
      try {
        const cachedRes = await fetch(
          `/api/reports/marked-pdf-cache?key=${encodeURIComponent(cacheKey)}`,
          { headers: authHeaders }
        );
        if (cachedRes.ok) {
          const buf = await cachedRes.arrayBuffer();
          if (buf.byteLength > 0) return new Uint8Array(buf);
        }
      } catch {
        // Cache miss — generate freshly
      }
    }
  }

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

      const fetchedSolutions = await Promise.all(
        missedQuestions.map(async (mq) => {
          const qNum = parseInt(mq.qLabel.replace(/\D/g, ""), 10);
          if (!qNum || Number.isNaN(qNum)) return null;
          try {
            const imgRes = await fetch(
              `/api/reports/solution-images?paper_id=${encodeURIComponent(String(resolvedPaperId))}&q=${qNum}`,
              { signal: AbortSignal.timeout(12000) }
            );
            if (!imgRes.ok) return null;
            const imgMime = imgRes.headers.get("content-type") || "image/jpeg";
            const imgBuf = new Uint8Array(await imgRes.arrayBuffer());
            return { mq, qNum, imgMime, imgBuf };
          } catch {
            return null;
          }
        })
      );

      for (const item of fetchedSolutions) {
        if (!item) continue;
        const { mq, qNum, imgMime, imgBuf } = item;
        try {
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
        signal: AbortSignal.timeout(15000),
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
      const coverW = 760;
      const margin = 36;
      const contentW = coverW - margin * 2;
      const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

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

      const tableW = contentW;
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

        type PageBlock = {
          img: Awaited<ReturnType<typeof pdf.embedPng>>;
          w: number;
          h: number;
          gapAfter: number;
        };
        const pageBlocks: PageBlock[] = [{ img: tImg, w: tableW, h: tH, gapAfter: 16 }];
        const postRowBlocks: PageBlock[] = [];
        let twoColRow: {
          leftImg: Awaited<ReturnType<typeof pdf.embedPng>>;
          rightImg: Awaited<ReturnType<typeof pdf.embedPng>>;
          leftW: number;
          rightW: number;
          h: number;
          gap: number;
        } | null = null;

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
            .sort((a, b) => a.pct - b.pct);

          const dpi = 2;
          const cw = contentW;
          const labelW = 240;
          const barX = labelW + 18;
          const barMaxW = 270;
          const topPad = 72;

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
          const ch = Math.max(220, topPad + totalRowsH + 22);
          const canvas = document.createElement("canvas");
          canvas.width = cw * dpi;
          canvas.height = ch * dpi;
          const ctx = canvas.getContext("2d");

          const drawWobbleRect = (
            c: CanvasRenderingContext2D,
            x: number,
            y: number,
            w: number,
            h: number,
            stroke: string,
            lw = 1.2
          ) => {
            c.beginPath();
            c.moveTo(x, y + 0.4);
            c.lineTo(x + w * 0.5, y - 0.4);
            c.lineTo(x + w, y + 0.3);
            c.lineTo(x + w - 0.3, y + h * 0.5);
            c.lineTo(x + w, y + h - 0.3);
            c.lineTo(x + w * 0.5, y + h + 0.4);
            c.lineTo(x, y + h - 0.3);
            c.lineTo(x + 0.3, y + h * 0.5);
            c.closePath();
            c.strokeStyle = stroke;
            c.lineWidth = lw;
            c.stroke();
          };

          if (ctx) {
            ctx.scale(dpi, dpi);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, cw, ch);

            drawWobbleRect(ctx, 1.5, 1.5, cw - 3, ch - 3, "#cbd5e1", 1.3);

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

              const barColor = it.pct >= 85 ? "#2e9b55" : it.pct >= 50 ? "#ee8a1d" : "#dd4242";
              const statusText = it.pct === 100 ? "full marks" : it.pct >= 50 ? "strong" : "needs revision";
              const bw = Math.max(4, (it.pct / 100) * barMaxW);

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

              drawWobbleRect(ctx, barX, ry + 6, bw, 21, barColor, 1.3);

              const rx = barX + bw + 9;
              ctx.fillStyle = "#1c2a47";
              ctx.font = `700 12px ${handFont}`;
              ctx.fillText(`${it.awarded}/${it.total} · ${it.pct}%`, rx, ry + 17);
              ctx.fillStyle = "#5a6a88";
              ctx.font = `500 10.5px ${handFont}`;
              ctx.fillText(statusText, rx, ry + 30);
            });

            const chartImg = await pdf.embedPng(canvas.toDataURL("image/png"));
            pageBlocks.push({ img: chartImg, w: cw, h: ch, gapAfter: 12 });

            const diagnosis = analyzeBehaviourFromQuestions(
              rawQuestions,
              marks,
              total,
              reportData?.grade_boundaries ?? null
            );

            const tScale = 2;
            const tblW = contentW;
            const colW = tblW / 3;
            const tblCols = [
              diagnosis.categories.blank,
              diagnosis.categories.proc,
              diagnosis.categories.silly,
            ];

            const mCan = document.createElement("canvas");
            const mCtx = mCan.getContext("2d");
            if (mCtx) {
              mCtx.font = `600 11.5px ${handFont}`;
              const colLines = tblCols.map((c) =>
                c.refs.length > 0 ? wrapLines(mCtx, c.refs.join(", "), colW - 22) : ["None"]
              );
              const maxLines = Math.max(1, ...colLines.map((l) => l.length));
              const hdrH = 32;
              const bodyPad = 12;
              const lineStep = 15;
              const tblH = Math.max(96, hdrH + bodyPad + maxLines * lineStep + 28);

              const tCan = document.createElement("canvas");
              tCan.width = Math.ceil(tblW * tScale);
              tCan.height = Math.ceil(tblH * tScale);
              const tCtx = tCan.getContext("2d");
              if (tCtx) {
                tCtx.scale(tScale, tScale);
                tCtx.fillStyle = "#ffffff";
                tCtx.fillRect(0, 0, tblW, tblH);

                tblCols.forEach((col, ci) => {
                  const cx = ci * colW;
                  tCtx.save();
                  tCtx.beginPath();
                  tCtx.rect(cx + 1, 1, colW - 2, hdrH);
                  tCtx.clip();
                  tCtx.fillStyle = col.tint;
                  tCtx.fillRect(cx, 0, colW, hdrH);
                  tCtx.restore();

                  if (ci > 0) {
                    tCtx.strokeStyle = "#e2e8f0";
                    tCtx.lineWidth = 1;
                    tCtx.beginPath();
                    tCtx.moveTo(cx, 4);
                    tCtx.lineTo(cx, tblH - 4);
                    tCtx.stroke();
                  }

                  tCtx.fillStyle = col.color;
                  tCtx.beginPath();
                  tCtx.arc(cx + 15, hdrH / 2, 4.5, 0, Math.PI * 2);
                  tCtx.fill();

                  tCtx.fillStyle = "#1c2a47";
                  tCtx.font = `700 12px ${handFont}`;
                  tCtx.textBaseline = "middle";
                  tCtx.fillText(`${col.title} (${col.refs.length})`, cx + 25, hdrH / 2 + 0.5);

                  tCtx.strokeStyle = "#e2e8f0";
                  tCtx.lineWidth = 1;
                  tCtx.beginPath();
                  tCtx.moveTo(cx + 4, hdrH);
                  tCtx.lineTo(cx + colW - 4, hdrH);
                  tCtx.stroke();

                  tCtx.fillStyle = col.refs.length > 0 ? "#1c2a47" : "#94a3b8";
                  tCtx.font = `600 11.5px ${handFont}`;
                  tCtx.textBaseline = "top";
                  colLines[ci].forEach((ln, li) => {
                    tCtx.fillText(ln, cx + 11, hdrH + 9 + li * lineStep);
                  });

                  tCtx.fillStyle = col.color;
                  tCtx.font = `700 11.5px ${handFont}`;
                  tCtx.fillText(`Lost marks: ${col.lostMarks} (${col.pctOfLost}%)`, cx + 11, tblH - 22);
                });

                drawWobbleRect(tCtx, 1.5, 1.5, tblW - 3, tblH - 3, "#cbd5e1", 1.3);
                const tblImg = await pdf.embedPng(tCan.toDataURL("image/png"));
                pageBlocks.push({ img: tblImg, w: tblW, h: tblH, gapAfter: 12 });
              }
            }

            const diagW = contentW;
            const diagH = 84;
            const dCan = document.createElement("canvas");
            dCan.width = Math.ceil(diagW * tScale);
            dCan.height = Math.ceil(diagH * tScale);
            const dCtx = dCan.getContext("2d");
            if (dCtx) {
              dCtx.scale(tScale, tScale);
              dCtx.fillStyle = "#ffffff";
              dCtx.fillRect(0, 0, diagW, diagH);
              dCtx.fillStyle = diagnosis.verdict.accentColor;
              dCtx.fillRect(1.5, 1.5, 6, diagH - 3);
              drawWobbleRect(dCtx, 1.5, 1.5, diagW - 3, diagH - 3, "#cbd5e1", 1.3);

              const drawPill = (px: number, py: number, txt: string): number => {
                dCtx.font = `600 10px ${handFont}`;
                const pw = dCtx.measureText(txt).width + 16;
                dCtx.fillStyle = "#f1f5f9";
                dCtx.beginPath();
                dCtx.roundRect(px, py, pw, 18, 9);
                dCtx.fill();
                dCtx.fillStyle = "#475569";
                dCtx.textBaseline = "middle";
                dCtx.fillText(txt, px + 8, py + 9);
                return px + pw + 6;
              };
              const p2x = drawPill(18, 12, "Main diagnosis");
              drawPill(p2x, 12, diagnosis.verdict.profileBadge);

              dCtx.fillStyle = "#14263d";
              dCtx.font = `700 15px ${handFont}`;
              dCtx.textBaseline = "top";
              dCtx.fillText(diagnosis.verdict.title, 18, 36);

              dCtx.fillStyle = "#475569";
              dCtx.font = `500 11px ${handFont}`;
              dCtx.fillText(diagnosis.verdict.description, 18, 59, diagW - 32);

              const diagImg = await pdf.embedPng(dCan.toDataURL("image/png"));
              pageBlocks.push({ img: diagImg, w: diagW, h: diagH, gapAfter: 12 });
            }

            // 2-Column Pencil-Style Canvas Row: Left = Where the lost marks went, Right = Recovery ladder
            const rowCardH = 236;
            const gapW = 12;
            const leftCardW = 264;
            const rightCardW = contentW - leftCardW - gapW;

            const donCan = document.createElement("canvas");
            donCan.width = Math.ceil(leftCardW * tScale);
            donCan.height = Math.ceil(rowCardH * tScale);
            const donCtx = donCan.getContext("2d");
            if (donCtx) {
              donCtx.scale(tScale, tScale);
              donCtx.fillStyle = "#ffffff";
              donCtx.fillRect(0, 0, leftCardW, rowCardH);
              drawWobbleRect(donCtx, 1.5, 1.5, leftCardW - 3, rowCardH - 3, "#cbd5e1", 1.3);

              donCtx.fillStyle = "#14263d";
              donCtx.font = `700 13.5px ${handFont}`;
              donCtx.textBaseline = "top";
              donCtx.fillText("Where the lost marks went", 14, 12);

              const cx = leftCardW / 2;
              const cy = 116;
              const rOuter = 68;
              const rInner = 40;
              const slices = [
                { val: diagnosis.categories.blank.lostMarks, color: diagnosis.categories.blank.color },
                { val: diagnosis.categories.proc.lostMarks, color: diagnosis.categories.proc.color },
                { val: diagnosis.categories.silly.lostMarks, color: diagnosis.categories.silly.color },
              ].filter((s) => s.val > 0);
              const sumSlices = slices.reduce((a, b) => a + b.val, 0);

              if (sumSlices > 0) {
                let startAng = -Math.PI / 2;
                slices.forEach((sl) => {
                  const sweep = (sl.val / sumSlices) * Math.PI * 2;
                  const endAng = startAng + sweep;

                  donCtx.save();
                  donCtx.beginPath();
                  donCtx.arc(cx, cy, rOuter, startAng, endAng);
                  donCtx.arc(cx, cy, rInner, endAng, startAng, true);
                  donCtx.closePath();
                  donCtx.clip();

                  donCtx.fillStyle = sl.color;
                  donCtx.globalAlpha = 0.2;
                  donCtx.fillRect(cx - rOuter - 4, cy - rOuter - 4, rOuter * 2 + 8, rOuter * 2 + 8);
                  donCtx.globalAlpha = 0.92;
                  donCtx.strokeStyle = sl.color;
                  donCtx.lineWidth = 2.0;
                  for (let hx = cx - rOuter - rOuter * 2; hx < cx + rOuter * 2; hx += 6) {
                    donCtx.beginPath();
                    donCtx.moveTo(hx, cy + rOuter + 4);
                    donCtx.lineTo(hx + rOuter * 2, cy - rOuter - 4);
                    donCtx.stroke();
                  }
                  donCtx.restore();

                  donCtx.strokeStyle = sl.color;
                  donCtx.lineWidth = 1.5;
                  donCtx.beginPath();
                  donCtx.arc(cx, cy, rOuter, startAng, endAng);
                  donCtx.arc(cx, cy, rInner, endAng, startAng, true);
                  donCtx.closePath();
                  donCtx.stroke();

                  startAng = endAng;
                });
              } else {
                donCtx.strokeStyle = "#23964f";
                donCtx.lineWidth = 2;
                donCtx.beginPath();
                donCtx.arc(cx, cy, (rOuter + rInner) / 2, 0, Math.PI * 2);
                donCtx.stroke();
              }

              donCtx.fillStyle = "#14263d";
              donCtx.font = `700 22px ${handFont}`;
              donCtx.textAlign = "center";
              donCtx.textBaseline = "middle";
              donCtx.fillText(`-${diagnosis.totalLost}`, cx, cy);

              donCtx.textAlign = "left";
              donCtx.font = `600 9.5px ${handFont}`;
              const legendItems = [
                { color: diagnosis.categories.blank.color, label: "Blank" },
                { color: diagnosis.categories.proc.color, label: "Wrong proc" },
                { color: diagnosis.categories.silly.color, label: "Silly" },
              ];
              let lx = 22;
              const ly = rowCardH - 22;
              legendItems.forEach((li) => {
                donCtx.fillStyle = li.color;
                donCtx.beginPath();
                donCtx.arc(lx, ly, 4, 0, Math.PI * 2);
                donCtx.fill();
                donCtx.fillStyle = "#475569";
                donCtx.fillText(li.label, lx + 8, ly);
                lx += donCtx.measureText(li.label).width + 24;
              });
            }

            const ladCan = document.createElement("canvas");
            ladCan.width = Math.ceil(rightCardW * tScale);
            ladCan.height = Math.ceil(rowCardH * tScale);
            const ladCtx = ladCan.getContext("2d");
            if (ladCtx) {
              ladCtx.scale(tScale, tScale);
              ladCtx.fillStyle = "#ffffff";
              ladCtx.fillRect(0, 0, rightCardW, rowCardH);
              drawWobbleRect(ladCtx, 1.5, 1.5, rightCardW - 3, rowCardH - 3, "#cbd5e1", 1.3);

              ladCtx.fillStyle = "#14263d";
              ladCtx.font = `700 13.5px ${handFont}`;
              ladCtx.textBaseline = "top";
              ladCtx.fillText("Recovery ladder", 14, 12);

              ladCtx.fillStyle = "#64748b";
              ladCtx.font = `italic 10px ${handFont}`;
              ladCtx.fillText("Shows what your score & grade would be if each error type were fixed.", 14, 32);

              const lLabelX = 14;
              const lBarX = 144;
              const lBarMaxW = rightCardW - lBarX - 118;
              const lBarH = 16;
              let lRowY = 66;
              const lRowStep = 38;

              diagnosis.recoverySteps.forEach((st) => {
                ladCtx.fillStyle = "#14263d";
                ladCtx.font = `600 11px ${handFont}`;
                ladCtx.textBaseline = "middle";
                ladCtx.fillText(st.label, lLabelX, lRowY + lBarH / 2);

                ladCtx.fillStyle = "#f1f5f9";
                ladCtx.fillRect(lBarX, lRowY, lBarMaxW, lBarH);
                ladCtx.strokeStyle = "#e2e8f0";
                ladCtx.lineWidth = 1;
                ladCtx.strokeRect(lBarX, lRowY, lBarMaxW, lBarH);

                const bw = Math.max(3, (st.pct / 100) * lBarMaxW);
                ladCtx.save();
                ladCtx.beginPath();
                ladCtx.rect(lBarX, lRowY, bw, lBarH);
                ladCtx.clip();
                ladCtx.fillStyle = st.color;
                ladCtx.globalAlpha = 0.22;
                ladCtx.fillRect(lBarX, lRowY, bw, lBarH);
                ladCtx.globalAlpha = 0.92;
                ladCtx.strokeStyle = st.color;
                ladCtx.lineWidth = 2.0;
                for (let hx = lBarX - 20; hx < lBarX + bw + 20; hx += 6) {
                  ladCtx.beginPath();
                  ladCtx.moveTo(hx, lRowY + lBarH + 2);
                  ladCtx.lineTo(hx + 16, lRowY - 2);
                  ladCtx.stroke();
                }
                ladCtx.restore();

                drawWobbleRect(ladCtx, lBarX, lRowY, bw, lBarH, st.color, 1.3);

                ladCtx.fillStyle = "#14263d";
                ladCtx.font = `700 11px ${handFont}`;
                ladCtx.fillText(`${st.score}/${st.total} (${st.pct}%) · ${st.grade}`, lBarX + lBarMaxW + 10, lRowY + lBarH / 2);

                lRowY += lRowStep;
              });
            }

            const leftImg = await pdf.embedPng(donCan.toDataURL("image/png"));
            const rightImg = await pdf.embedPng(ladCan.toDataURL("image/png"));
            twoColRow = { leftImg, rightImg, leftW: leftCardW, rightW: rightCardW, h: rowCardH, gap: gapW };

            // Helper to measure & draw wrapped text on canvas
            const wrapCanvasText = (
              c: CanvasRenderingContext2D,
              txt: string,
              maxW: number
            ): string[] => {
              const words = txt.split(/\s+/).filter(Boolean);
              const lines: string[] = [];
              let cur = "";
              for (const w of words) {
                const cand = cur ? `${cur} ${w}` : w;
                if (c.measureText(cand).width <= maxW) {
                  cur = cand;
                } else {
                  if (cur) lines.push(cur);
                  cur = w;
                }
              }
              if (cur) lines.push(cur);
              return lines.length > 0 ? lines : [txt];
            };

            // 1. Behaviour signals card
            if (diagnosis.signals.length > 0) {
              const sigW = contentW;
              const mSigCan = document.createElement("canvas");
              const mSigCtx = mSigCan.getContext("2d");
              if (mSigCtx) {
                mSigCtx.font = `500 11px ${handFont}`;
                const sigItems = diagnosis.signals.map((sig) => {
                  const lines = wrapCanvasText(mSigCtx, `${sig.title} ${sig.body}`, sigW - 56);
                  const boxH = Math.max(32, lines.length * 15 + 14);
                  return { ...sig, lines, boxH };
                });
                const sigCardH = 42 + sigItems.reduce((a, it) => a + it.boxH + 8, 0) + 6;
                const sCan = document.createElement("canvas");
                sCan.width = Math.ceil(sigW * tScale);
                sCan.height = Math.ceil(sigCardH * tScale);
                const sCtx = sCan.getContext("2d");
                if (sCtx) {
                  sCtx.scale(tScale, tScale);
                  sCtx.fillStyle = "#ffffff";
                  sCtx.fillRect(0, 0, sigW, sigCardH);
                  drawWobbleRect(sCtx, 1.5, 1.5, sigW - 3, sigCardH - 3, "#cbd5e1", 1.3);

                  sCtx.fillStyle = "#14263d";
                  sCtx.font = `700 13.5px ${handFont}`;
                  sCtx.textBaseline = "top";
                  sCtx.fillText("Behaviour signals", 14, 12);

                  let sy = 38;
                  sigItems.forEach((it) => {
                    sCtx.fillStyle = "#fff8e8";
                    sCtx.beginPath();
                    sCtx.roundRect(14, sy, sigW - 28, it.boxH, 8);
                    sCtx.fill();
                    drawWobbleRect(sCtx, 14, sy, sigW - 28, it.boxH, "#f1d9a5", 1.1);

                    sCtx.textBaseline = "top";
                    it.lines.forEach((ln, li) => {
                      if (li === 0 && ln.startsWith(it.title)) {
                        sCtx.fillStyle = "#14263d";
                        sCtx.font = `700 11px ${handFont}`;
                        sCtx.fillText(it.title, 24, sy + 8);
                        const tw = sCtx.measureText(it.title + " ").width;
                        sCtx.font = `500 11px ${handFont}`;
                        sCtx.fillText(ln.slice(it.title.length).trimStart(), 24 + tw, sy + 8);
                      } else {
                        sCtx.fillStyle = "#14263d";
                        sCtx.font = `500 11px ${handFont}`;
                        sCtx.fillText(ln, 24, sy + 8 + li * 15);
                      }
                    });
                    sy += it.boxH + 8;
                  });

                  const sigImg = await pdf.embedPng(sCan.toDataURL("image/png"));
                  postRowBlocks.push({ img: sigImg, w: sigW, h: sigCardH, gapAfter: 12 });
                }
              }
            }

            // 2. Action plan, highest priority first
            if (diagnosis.actionPlan.length > 0) {
              const planW = contentW;
              const mPlanCan = document.createElement("canvas");
              const mPlanCtx = mPlanCan.getContext("2d");
              if (mPlanCtx) {
                mPlanCtx.font = `500 11px ${handFont}`;
                const planItems = diagnosis.actionPlan.map((ap) => {
                  const partsStr = `Parts: ${ap.parts.join(", ")}`;
                  const partsLines = wrapCanvasText(mPlanCtx, partsStr, planW - 58);
                  const bulletLines = ap.bullets.map((b) => wrapCanvasText(mPlanCtx, b, planW - 72));
                  const doneLines = wrapCanvasText(mPlanCtx, `Done when: ${ap.doneWhen}`, planW - 58);
                  const boxH =
                    34 +
                    partsLines.length * 14 +
                    8 +
                    bulletLines.reduce((acc, bl) => acc + bl.length * 14 + 3, 0) +
                    8 +
                    doneLines.length * 14 +
                    10;
                  return { ...ap, partsLines, bulletLines, doneLines, boxH };
                });

                const planCardH = 42 + planItems.reduce((a, it) => a + it.boxH + 10, 0) + 4;
                const pCan = document.createElement("canvas");
                pCan.width = Math.ceil(planW * tScale);
                pCan.height = Math.ceil(planCardH * tScale);
                const pCtx = pCan.getContext("2d");
                if (pCtx) {
                  pCtx.scale(tScale, tScale);
                  pCtx.fillStyle = "#ffffff";
                  pCtx.fillRect(0, 0, planW, planCardH);
                  drawWobbleRect(pCtx, 1.5, 1.5, planW - 3, planCardH - 3, "#cbd5e1", 1.3);

                  pCtx.fillStyle = "#14263d";
                  pCtx.font = `700 13.5px ${handFont}`;
                  pCtx.textBaseline = "top";
                  pCtx.fillText("Action plan, highest priority first", 14, 12);

                  let py = 38;
                  planItems.forEach((it) => {
                    pCtx.fillStyle = "#ffffff";
                    pCtx.fillRect(14, py, planW - 28, it.boxH);
                    pCtx.fillStyle = it.color;
                    pCtx.fillRect(14, py, 5, it.boxH);
                    drawWobbleRect(pCtx, 14, py, planW - 28, it.boxH, "#cbd5e1", 1.1);

                    let iy = py + 10;
                    pCtx.fillStyle = "#14263d";
                    pCtx.font = `700 12.5px ${handFont}`;
                    pCtx.fillText(`${it.priority}. ${it.head}: ${it.lostMarks} marks at stake`, 28, iy);
                    iy += 20;

                    pCtx.fillStyle = "#62718a";
                    pCtx.font = `500 10.5px ${handFont}`;
                    it.partsLines.forEach((ln) => {
                      pCtx.fillText(ln, 28, iy);
                      iy += 14;
                    });
                    iy += 6;

                    pCtx.fillStyle = "#14263d";
                    pCtx.font = `500 11px ${handFont}`;
                    it.bulletLines.forEach((bl) => {
                      pCtx.beginPath();
                      pCtx.arc(34, iy + 6, 2.2, 0, Math.PI * 2);
                      pCtx.fill();
                      bl.forEach((ln) => {
                        pCtx.fillText(ln, 44, iy);
                        iy += 14;
                      });
                      iy += 3;
                    });
                    iy += 5;

                    it.doneLines.forEach((ln, li) => {
                      if (li === 0 && ln.startsWith("Done when:")) {
                        pCtx.font = `700 11px ${handFont}`;
                        pCtx.fillText("Done when:", 28, iy);
                        const dw = pCtx.measureText("Done when: ").width;
                        pCtx.font = `500 11px ${handFont}`;
                        pCtx.fillText(ln.slice("Done when:".length).trimStart(), 28 + dw, iy);
                      } else {
                        pCtx.font = `500 11px ${handFont}`;
                        pCtx.fillText(ln, 28, iy);
                      }
                      iy += 14;
                    });

                    py += it.boxH + 10;
                  });

                  const planImg = await pdf.embedPng(pCan.toDataURL("image/png"));
                  postRowBlocks.push({ img: planImg, w: planW, h: planCardH, gapAfter: 12 });
                }
              }
            }

            // 3. 7-day routine (3-column grid)
            if (diagnosis.weeklyRoutine.length > 0) {
              const wkW = contentW;
              const mWkCan = document.createElement("canvas");
              const mWkCtx = mWkCan.getContext("2d");
              if (mWkCtx) {
                mWkCtx.font = `500 10.5px ${handFont}`;
                const cellGap = 10;
                const cellW = (wkW - 28 - cellGap * 2) / 3;
                const dayCards = diagnosis.weeklyRoutine.map((d) => ({
                  ...d,
                  lines: wrapCanvasText(mWkCtx, d.task, cellW - 20),
                }));
                const rowCounts = Math.ceil(dayCards.length / 3);
                const rowHeights: number[] = [];
                for (let r = 0; r < rowCounts; r++) {
                  const slice = dayCards.slice(r * 3, r * 3 + 3);
                  const maxL = Math.max(1, ...slice.map((c) => c.lines.length));
                  rowHeights.push(Math.max(58, 30 + maxL * 14 + 10));
                }
                const wkCardH = 42 + rowHeights.reduce((a, b) => a + b + cellGap, 0) + 4;
                const wCan = document.createElement("canvas");
                wCan.width = Math.ceil(wkW * tScale);
                wCan.height = Math.ceil(wkCardH * tScale);
                const wCtx = wCan.getContext("2d");
                if (wCtx) {
                  wCtx.scale(tScale, tScale);
                  wCtx.fillStyle = "#ffffff";
                  wCtx.fillRect(0, 0, wkW, wkCardH);
                  drawWobbleRect(wCtx, 1.5, 1.5, wkW - 3, wkCardH - 3, "#cbd5e1", 1.3);

                  wCtx.fillStyle = "#14263d";
                  wCtx.font = `700 13.5px ${handFont}`;
                  wCtx.textBaseline = "top";
                  wCtx.fillText("7-day routine", 14, 12);

                  let wy = 38;
                  for (let r = 0; r < rowCounts; r++) {
                    const rh = rowHeights[r];
                    for (let c = 0; c < 3; c++) {
                      const card = dayCards[r * 3 + c];
                      if (!card) continue;
                      const cx = 14 + c * (cellW + cellGap);
                      wCtx.fillStyle = "#ffffff";
                      wCtx.fillRect(cx, wy, cellW, rh);
                      drawWobbleRect(wCtx, cx, wy, cellW, rh, "#cbd5e1", 1.1);

                      wCtx.fillStyle = "#14263d";
                      wCtx.font = `700 11.5px ${handFont}`;
                      wCtx.fillText(card.day, cx + 10, wy + 8);

                      wCtx.font = `500 10.5px ${handFont}`;
                      card.lines.forEach((ln, li) => {
                        wCtx.fillText(ln, cx + 10, wy + 26 + li * 14);
                      });
                    }
                    wy += rh + cellGap;
                  }

                  const wkImg = await pdf.embedPng(wCan.toDataURL("image/png"));
                  postRowBlocks.push({ img: wkImg, w: wkW, h: wkCardH, gapAfter: 0 });
                }
              }
            }
          }
        }

        // Compute dynamic Page 1 height to fit all blocks with zero clipping
        const headerH = 96;
        const blocksH = pageBlocks.reduce((acc, b) => acc + b.h + b.gapAfter, 0);
        const twoColH = twoColRow ? twoColRow.h + 12 : 0;
        const postH = postRowBlocks.reduce((acc, b) => acc + b.h + b.gapAfter, 0);
        const coverH = Math.max(841.89, headerH + blocksH + twoColH + postH + margin);

        const coverPage = pdf.insertPage(0, [coverW, coverH]);
        coverPage.drawRectangle({
          x: 0,
          y: 0,
          width: coverW,
          height: coverH,
          color: rgb(1, 1, 1),
        });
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

        let cursorY = coverH - headerH;
        for (const blk of pageBlocks) {
          coverPage.drawImage(blk.img, {
            x: margin,
            y: cursorY - blk.h,
            width: blk.w,
            height: blk.h,
          });
          cursorY -= blk.h + blk.gapAfter;
        }
        if (twoColRow) {
          coverPage.drawImage(twoColRow.leftImg, {
            x: margin,
            y: cursorY - twoColRow.h,
            width: twoColRow.leftW,
            height: twoColRow.h,
          });
          coverPage.drawImage(twoColRow.rightImg, {
            x: margin + twoColRow.leftW + twoColRow.gap,
            y: cursorY - twoColRow.h,
            width: twoColRow.rightW,
            height: twoColRow.h,
          });
          cursorY -= twoColRow.h + 12;
        }
        for (const blk of postRowBlocks) {
          coverPage.drawImage(blk.img, {
            x: margin,
            y: cursorY - blk.h,
            width: blk.w,
            height: blk.h,
          });
          cursorY -= blk.h + blk.gapAfter;
        }
      }
    } catch {
      // If cover page fails, continue with stamped PDF
    }
  }

  const outBytes = await pdf.save();
  const finalBytes =
    cfg.enabled !== false && typeof document !== "undefined"
      ? await applyStampToPdfBytes(outBytes, cfg, { marks, total, grade }, 1)
      : outBytes;

  if (typeof window !== "undefined" && cacheKey && finalBytes.byteLength > 0) {
    fetch(`/api/reports/marked-pdf-cache?key=${encodeURIComponent(cacheKey)}`, {
      method: "PUT",
      headers: { ...authHeaders, "Content-Type": "application/pdf" },
      body: new Blob([new Uint8Array(finalBytes)], { type: "application/pdf" }),
    }).catch(() => null);
  }
  return finalBytes;
}
