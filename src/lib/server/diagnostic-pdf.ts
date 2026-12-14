import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { resolveSyllabusTopicName, type SyllabusLookupMaps } from "@/lib/syllabus-lookup";
import { loadSyllabusTopicMapFromDb } from "@/lib/server/syllabus-db";

const A4_W = 595.28;
const A4_H = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 45;
const MARGIN_BOTTOM = 45;
const CONTENT_W = A4_W - MARGIN_X * 2; // 523.28

function hexRgb(hex: string) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

const C_NAVY = hexRgb("#0f172a");
const C_SLATE_DARK = hexRgb("#1e293b");
const C_BODY = hexRgb("#334155");
const C_MUTED = hexRgb("#64748b");
const C_BLUE = hexRgb("#0284c7");
const C_AMBER_TEXT = hexRgb("#b45309");
const C_BORDER = hexRgb("#cbd5e1");
const C_GRID = hexRgb("#e2e8f0");
const C_BG_HEAD = hexRgb("#e2e8f0");
const C_BG_SUBHEAD = hexRgb("#f1f5f9");
const C_BG_LIGHT = hexRgb("#f8fafc");
const C_BG_GREEN = hexRgb("#ecfdf5");
const C_BG_ROSE = hexRgb("#fff1f2");
const C_BG_AMBER = hexRgb("#fffbeb");
const C_TEXT_GREEN = hexRgb("#15803d");
const C_TEXT_ROSE = hexRgb("#b91c1c");
const C_BORDER_AMBER = hexRgb("#f59e0b");
const C_WHITE = rgb(1, 1, 1);

function formatMarkBadge(rawCode: string, awarded: boolean): string {
  const cleaned = String(rawCode || "M1")
    .trim()
    .replace(/^[+xX✓✗]\s*/, "");
  const m = cleaned.match(/^([a-zA-Z]+)\s*(\d*)\s*(.*)$/);
  if (!m) return awarded ? cleaned || "M1" : "M0";
  const letters = m[1];
  const digits = m[2] || "1";
  const qualifier = (m[3] || "").replace(/\s+/g, "");
  return awarded ? `${letters}${digits}${qualifier}` : `${letters}0`;
}

function markWeightFromCode(rawCode: string): number {
  const m = String(rawCode || "").match(/(\d+)/);
  if (m) {
    const n = parseInt(m[1], 10);
    return n > 0 ? n : 1;
  }
  return 1;
}

interface FontSet {
  reg: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
}

function sanitizeWinAnsi(text: string): string {
  // Replace common Unicode symbols not in WinAnsi encoding so pdf-lib never throws
  return String(text || "")
    .replace(/\u2022/g, "-")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/\u00d7/g, "x")
    .replace(/\u00f7/g, "/")
    .replace(/\u2192/g, "->")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2013|\u2014/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = sanitizeWinAnsi(text);
  const out: string[] = [];
  for (const para of clean.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (let word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) out.push(line);
      while (font.widthOfTextAtSize(word, size) > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) {
          cut--;
        }
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out;
}

interface StyledSegment {
  text: string;
  font: "reg" | "bold" | "italic";
  color: ReturnType<typeof rgb>;
}

function wrapStyledLines(
  segments: StyledSegment[],
  fonts: FontSet,
  size: number,
  maxWidth: number
): Array<{ text: string; font: PDFFont; color: ReturnType<typeof rgb> }> {
  const result: Array<{ text: string; font: PDFFont; color: ReturnType<typeof rgb> }> = [];
  for (const seg of segments) {
    const f = fonts[seg.font];
    const wrapped = wrapText(seg.text, f, size, maxWidth);
    for (const ln of wrapped) {
      if (ln) result.push({ text: ln, font: f, color: seg.color });
    }
  }
  return result;
}

function drawBox(
  page: PDFPage,
  x: number,
  topY: number,
  w: number,
  h: number,
  fill?: ReturnType<typeof rgb>,
  border?: ReturnType<typeof rgb>,
  borderWidth = 0.5
) {
  page.drawRectangle({
    x,
    y: topY - h,
    width: w,
    height: h,
    color: fill,
    borderColor: border,
    borderWidth: border ? borderWidth : 0,
  });
}

function stampHeaderAndFooter(
  pages: PDFPage[],
  fonts: FontSet,
  headerLabel: string,
  footerLeft: string
) {
  const total = pages.length;
  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    // Header
    page.drawText(sanitizeWinAnsi(headerLabel), {
      x: MARGIN_X,
      y: A4_H - 28,
      size: 7.5,
      font: fonts.reg,
      color: C_MUTED,
    });
    page.drawLine({
      start: { x: MARGIN_X, y: A4_H - 34 },
      end: { x: A4_W - MARGIN_X, y: A4_H - 34 },
      thickness: 0.4,
      color: C_GRID,
    });

    // Footer
    page.drawLine({
      start: { x: MARGIN_X, y: 32 },
      end: { x: A4_W - MARGIN_X, y: 32 },
      thickness: 0.4,
      color: C_GRID,
    });
    page.drawText(sanitizeWinAnsi(footerLeft), {
      x: MARGIN_X,
      y: 20,
      size: 7.5,
      font: fonts.reg,
      color: C_MUTED,
    });
    const pageStr = `Page ${pageNum} of ${total}`;
    const pw = fonts.reg.widthOfTextAtSize(pageStr, 7.5);
    page.drawText(pageStr, {
      x: A4_W - MARGIN_X - pw,
      y: 20,
      size: 7.5,
      font: fonts.reg,
      color: C_MUTED,
    });
  });
}

function normalizeQuestionData(
  q: Record<string, any>,
  idx: number,
  subjectCode?: string,
  syllabusMaps?: SyllabusLookupMaps | null
) {
  const g = q.grading && typeof q.grading === "object" ? q.grading : q;
  const rawParts: any[] = Array.isArray(g.parts_grading)
    ? g.parts_grading
    : Array.isArray(q.parts)
    ? q.parts
    : [];

  const rawChapter = String(q.chapter_title || q.topic || q.topic_tag || "General");

  return {
    question_number: Number(q.question_number ?? q.paper_info?.question_number ?? idx + 1),
    chapter_title: resolveSyllabusTopicName(rawChapter, subjectCode, syllabusMaps) || "General",
    marks_awarded: Number(g.student_marks_awarded ?? g.marks_awarded ?? q.marks_awarded ?? 0),
    total_marks: Number(g.total_marks_available ?? q.paper_info?.total_marks ?? g.total_marks ?? q.total_marks ?? 0),
    examiner_feedback: String(
      g.question_feedback || q.examiner_feedback || q.overall_comment || q.feedback || ""
    ).trim(),
    is_failed: Boolean(q.is_failed),
    parts: rawParts.map((p, pi) => {
      const mpa: any[] = Array.isArray(p.mark_points_awarded) ? p.mark_points_awarded : [];
      const markPoints = mpa
        .filter((m) => m && typeof m === "object")
        .map((m) => {
          const code = String(m.code || "M1").trim();
          const awarded = Boolean(m.awarded);
          const weight = markWeightFromCode(code);
          return {
            code,
            badge: formatMarkBadge(code, awarded),
            awarded,
            weight,
            reason: String(m.reason || (awarded ? "Credit awarded." : "Mark not earned.")).trim(),
          };
        });
      const fallbackRubric = Array.isArray(p.rubric_points)
        ? p.rubric_points.join(", ")
        : String(p.rubric_points || p.mark_breakdown || "");
      const codes =
        markPoints.length > 0
          ? markPoints.map((m) => m.badge).join(", ")
          : fallbackRubric || "-";
      return {
        part_label: String(p.part_label || p.label || `(${String.fromCharCode(97 + pi)})`),
        student_answer: String(
          p.student_answer_detected || p.student_answer || p.transcribed_answer || ""
        ).trim(),
        working_summary: String(
          p.working_summary || p.student_working || p.working || ""
        ).trim(),
        examiner_feedback: String(p.examiner_feedback || p.feedback || "").trim(),
        codes_display: codes,
        mark_points: markPoints,
        marks_awarded: Number(p.marks_awarded ?? 0),
        marks_available: Number(p.marks_available ?? p.total_marks ?? 0),
        needs_manual_review: Boolean(p.needs_manual_review),
        review_note: String(p.review_note || "Handwriting read inconsistently."),
      };
    }),
  };
}

class PageCursor {
  pdf: PDFDocument;
  fonts: FontSet;
  pages: PDFPage[] = [];
  page!: PDFPage;
  y: number = A4_H - MARGIN_TOP;

  constructor(pdf: PDFDocument, fonts: FontSet) {
    this.pdf = pdf;
    this.fonts = fonts;
    this.newPage();
  }

  newPage() {
    this.page = this.pdf.addPage([A4_W, A4_H]);
    this.pages.push(this.page);
    this.y = A4_H - MARGIN_TOP;
  }

  ensureSpace(neededHeight: number) {
    if (this.y - neededHeight < MARGIN_BOTTOM) {
      this.newPage();
    }
  }
}

function renderAuditAndInsights(
  cur: PageCursor,
  report: Record<string, any>,
  includeTeacherVerification: boolean,
  syllabusMaps?: SyllabusLookupMaps | null
) {
  const { fonts } = cur;
  const rawQuestions: any[] = Array.isArray(report.questions) ? report.questions : [];
  const paperCode = String(report.paper_code || "WST01/01");
  const questions = rawQuestions
    .map((q, i) => normalizeQuestionData(q, i, paperCode, syllabusMaps))
    .sort((a, b) => a.question_number - b.question_number);

  cur.ensureSpace(36);
  cur.page.drawText("Detailed Senior Examiner Audit & Transcriptions", {
    x: MARGIN_X,
    y: cur.y - 12,
    size: 12,
    font: fonts.bold,
    color: C_SLATE_DARK,
  });
  cur.y -= 24;

  const colW = [38, 353, 72, 60];
  const fontSize = 8.2;
  const lineH = 11.2;

  for (const q of questions) {
    // Expand each part into ONE ROW PER MARK POINT with soft pastel status tinting:
    // - Full marks on part -> soft green (#ecfdf5)
    // - Partial marks on part -> soft yellow (#fffbeb)
    // - Zero marks on part -> soft red (#fff1f2)
    const qHeadH = 20;
    const colHeadH = 18;

    interface MarkRow {
      partLabel: string;
      midLines: Array<{ text: string; font: PDFFont; color: ReturnType<typeof rgb> }>;
      badge: string;
      badgeEarned: boolean;
      markStr: string;
      rowBg: ReturnType<typeof rgb>;
      rowH: number;
    }

    const preparedRows: MarkRow[] = [];

    for (const p of q.parts) {
      const partBg =
        p.marks_available > 0 && p.marks_awarded >= p.marks_available
          ? C_BG_GREEN
          : p.marks_awarded > 0
          ? C_BG_AMBER
          : C_BG_ROSE;

      if (p.mark_points.length > 0) {
        p.mark_points.forEach((mp, mpIdx) => {
          const segs: StyledSegment[] = [];
          if (mpIdx === 0) {
            segs.push({
              text: `Answer: ${p.student_answer || "-"}`,
              font: "bold",
              color: C_BODY,
            });
            if (p.working_summary) {
              segs.push({ text: p.working_summary, font: "reg", color: C_MUTED });
            }
          }
          segs.push({
            text: `${mp.badge}: ${mp.reason}`,
            font: "italic",
            color: mp.awarded ? C_TEXT_GREEN : C_TEXT_ROSE,
          });
          if (mpIdx === p.mark_points.length - 1 && includeTeacherVerification && p.needs_manual_review) {
            segs.push({
              text: `Manual review: ${p.review_note}`,
              font: "bold",
              color: C_AMBER_TEXT,
            });
          }
          const midLines = wrapStyledLines(segs, fonts, fontSize, colW[1] - 10);
          const rowH = Math.max(19, Math.max(midLines.length, 1) * lineH + 7);
          preparedRows.push({
            partLabel: mpIdx === 0 ? p.part_label : "",
            midLines,
            badge: mp.badge,
            badgeEarned: mp.awarded,
            markStr: `${mp.awarded ? mp.weight : 0}/${mp.weight}`,
            rowBg: partBg,
            rowH,
          });
        });
      } else {
        const segs: StyledSegment[] = [
          { text: `Answer: ${p.student_answer || "-"}`, font: "bold", color: C_BODY },
        ];
        if (p.working_summary) segs.push({ text: p.working_summary, font: "reg", color: C_MUTED });
        if (p.examiner_feedback) {
          segs.push({ text: `Examiner: ${p.examiner_feedback}`, font: "italic", color: C_BLUE });
        }
        const midLines = wrapStyledLines(segs, fonts, fontSize, colW[1] - 10);
        const rowH = Math.max(20, Math.max(midLines.length, 1) * lineH + 8);
        preparedRows.push({
          partLabel: p.part_label,
          midLines,
          badge: p.codes_display,
          badgeEarned: p.marks_awarded >= p.marks_available && p.marks_available > 0,
          markStr: `${p.marks_awarded}/${p.marks_available}`,
          rowBg: partBg,
          rowH,
        });
      }
    }

    const fbLines = q.examiner_feedback
      ? wrapText(`Question Feedback: ${q.examiner_feedback}`, fonts.italic, 8, CONTENT_W - 12)
      : [];
    const fbH = fbLines.length > 0 ? fbLines.length * 10.5 + 8 : 0;
    const fullBlockH =
      qHeadH +
      colHeadH +
      preparedRows.reduce((s, r) => s + r.rowH, 0) +
      fbH;

    // Keep small/medium blocks together on one page when possible
    if (fullBlockH <= A4_H - MARGIN_TOP - MARGIN_BOTTOM) {
      cur.ensureSpace(fullBlockH);
    } else {
      cur.ensureSpace(qHeadH + colHeadH + (preparedRows[0]?.rowH || 24));
    }

    // Question title bar
    drawBox(cur.page, MARGIN_X, cur.y, CONTENT_W, qHeadH, C_BG_HEAD, C_BORDER);
    cur.page.drawText(
      sanitizeWinAnsi(`Question ${q.question_number} - ${q.chapter_title}`),
      {
        x: MARGIN_X + 6,
        y: cur.y - 13,
        size: 8.5,
        font: fonts.bold,
        color: C_BODY,
      }
    );
    const mStr = `${q.marks_awarded} / ${q.total_marks} Marks`;
    const mw = fonts.bold.widthOfTextAtSize(mStr, 8.5);
    cur.page.drawText(mStr, {
      x: MARGIN_X + CONTENT_W - 6 - mw,
      y: cur.y - 13,
      size: 8.5,
      font: fonts.bold,
      color: C_BODY,
    });
    cur.y -= qHeadH;

    // Column headers
    const headers = ["Part", "Transcribed Working & Per-Mark Examiner Details", "Mark Code", "Marks"];
    let cx = MARGIN_X;
    headers.forEach((h, i) => {
      drawBox(cur.page, cx, cur.y, colW[i], colHeadH, C_BG_SUBHEAD, C_BORDER);
      cur.page.drawText(h, {
        x: cx + 5,
        y: cur.y - 12,
        size: 8.2,
        font: fonts.bold,
        color: C_BODY,
      });
      cx += colW[i];
    });
    cur.y -= colHeadH;

    // Per-mark rows with soft pastel tinting
    for (const row of preparedRows) {
      if (cur.y - row.rowH < MARGIN_BOTTOM) {
        cur.newPage();
      }
      let rx = MARGIN_X;
      colW.forEach((w) => {
        drawBox(cur.page, rx, cur.y, w, row.rowH, row.rowBg, C_GRID);
        rx += w;
      });

      if (row.partLabel) {
        cur.page.drawText(sanitizeWinAnsi(row.partLabel), {
          x: MARGIN_X + 5,
          y: cur.y - 12,
          size: fontSize,
          font: fonts.bold,
          color: C_BODY,
        });
      }

      let ty = cur.y - 11.5;
      for (const ln of row.midLines) {
        cur.page.drawText(ln.text, {
          x: MARGIN_X + colW[0] + 5,
          y: ty,
          size: fontSize,
          font: ln.font,
          color: ln.color,
        });
        ty -= lineH;
      }

      const bTxt = sanitizeWinAnsi(row.badge);
      const bw = fonts.bold.widthOfTextAtSize(bTxt, fontSize);
      cur.page.drawText(bTxt, {
        x: MARGIN_X + colW[0] + colW[1] + Math.max(5, (colW[2] - bw) / 2),
        y: cur.y - 12,
        size: fontSize,
        font: fonts.bold,
        color: row.badgeEarned ? C_TEXT_GREEN : C_TEXT_ROSE,
      });

      const mkw = fonts.bold.widthOfTextAtSize(row.markStr, fontSize);
      cur.page.drawText(row.markStr, {
        x: MARGIN_X + colW[0] + colW[1] + colW[2] + (colW[3] - mkw) / 2,
        y: cur.y - 12,
        size: fontSize,
        font: fonts.bold,
        color: row.badgeEarned ? C_TEXT_GREEN : C_TEXT_ROSE,
      });

      cur.y -= row.rowH;
    }

    // Question feedback bar
    if (fbH > 0) {
      cur.ensureSpace(fbH);
      drawBox(cur.page, MARGIN_X, cur.y, CONTENT_W, fbH, C_BG_LIGHT, C_GRID);
      let fy = cur.y - 11;
      for (const ln of fbLines) {
        cur.page.drawText(ln, {
          x: MARGIN_X + 6,
          y: fy,
          size: 8,
          font: fonts.italic,
          color: C_MUTED,
        });
        fy -= 10.5;
      }
      cur.y -= fbH;
    }

    cur.y -= 10;
  }

  // Pedagogical Insights & Targeted Revision Roadmap
  const strengths: string[] = Array.isArray(report.strengths_summary)
    ? report.strengths_summary.map(String)
    : [];
  const improvements: string[] = Array.isArray(report.improvement_summary)
    ? report.improvement_summary.map(String)
    : [];

  const leftText =
    strengths.length > 0
      ? strengths.map((s) => `- ${s}`).join("\n")
      : "Strong algebraic foundation and working shown.";
  const rightText =
    improvements.length > 0
      ? improvements.map((im) => `- ${im}`).join("\n")
      : "Review exact rounding rules and precision.";

  const insightColW = [260, 263.28];
  const leftLines = wrapText(leftText, fonts.reg, 8.5, insightColW[0] - 12);
  const rightLines = wrapText(rightText, fonts.reg, 8.5, insightColW[1] - 12);
  const insHdrH = 22;
  const insBodyH = Math.max(40, Math.max(leftLines.length, rightLines.length) * 11.5 + 12);

  cur.ensureSpace(24 + insHdrH + insBodyH);
  cur.page.drawText("Pedagogical Insights & Targeted Revision Roadmap", {
    x: MARGIN_X,
    y: cur.y - 12,
    size: 12,
    font: fonts.bold,
    color: C_SLATE_DARK,
  });
  cur.y -= 22;

  drawBox(cur.page, MARGIN_X, cur.y, insightColW[0], insHdrH, C_BG_GREEN, C_BORDER);
  drawBox(cur.page, MARGIN_X + insightColW[0], cur.y, insightColW[1], insHdrH, C_BG_ROSE, C_BORDER);
  cur.page.drawText("Identified Candidate Strengths", {
    x: MARGIN_X + 6,
    y: cur.y - 14,
    size: 8.5,
    font: fonts.bold,
    color: C_BODY,
  });
  cur.page.drawText("Key Areas for Improvement & Common Pitfalls", {
    x: MARGIN_X + insightColW[0] + 6,
    y: cur.y - 14,
    size: 8.5,
    font: fonts.bold,
    color: C_BODY,
  });
  cur.y -= insHdrH;

  drawBox(cur.page, MARGIN_X, cur.y, insightColW[0], insBodyH, C_WHITE, C_GRID);
  drawBox(cur.page, MARGIN_X + insightColW[0], cur.y, insightColW[1], insBodyH, C_WHITE, C_GRID);

  let ly = cur.y - 12;
  for (const ln of leftLines) {
    cur.page.drawText(ln, { x: MARGIN_X + 6, y: ly, size: 8.5, font: fonts.reg, color: C_BODY });
    ly -= 11.5;
  }
  let ry = cur.y - 12;
  for (const ln of rightLines) {
    cur.page.drawText(ln, {
      x: MARGIN_X + insightColW[0] + 6,
      y: ry,
      size: 8.5,
      font: fonts.reg,
      color: C_BODY,
    });
    ry -= 11.5;
  }
  cur.y -= insBodyH;

  if (includeTeacherVerification) {
    const reviewItems: string[] = Array.isArray(report.manual_review_items)
      ? report.manual_review_items.map(String)
      : [];
    if (reviewItems.length > 0) {
      const rText =
        "Teacher verification required - independent AI reads of the handwriting disagreed on:\n" +
        reviewItems.map((n) => `- ${n}`).join("\n");
      const rLines = wrapText(rText, fonts.reg, 8.5, CONTENT_W - 16);
      const rH = rLines.length * 11.5 + 14;
      cur.y -= 10;
      cur.ensureSpace(rH);
      drawBox(cur.page, MARGIN_X, cur.y, CONTENT_W, rH, C_BG_AMBER, C_BORDER_AMBER, 0.7);
      let rvy = cur.y - 13;
      rLines.forEach((ln, idx) => {
        cur.page.drawText(ln, {
          x: MARGIN_X + 8,
          y: rvy,
          size: 8.5,
          font: idx === 0 ? fonts.bold : fonts.reg,
          color: C_BODY,
        });
        rvy -= 11.5;
      });
      cur.y -= rH;
    }
  }
}

export async function buildAuditAppendixPdfBytes(
  report: Record<string, any>
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts: FontSet = {
    reg: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };

  const syllabusMaps = await loadSyllabusTopicMapFromDb();
  const cur = new PageCursor(pdf, fonts);
  renderAuditAndInsights(cur, report, false, syllabusMaps);

  const paperTitle = String(report.paper_title || "Examination Paper");
  stampHeaderAndFooter(
    cur.pages,
    fonts,
    `MarkWise Examination Diagnostic - ${paperTitle}`,
    "Confidential - Pearson Edexcel IAL Mathematics Auto-Grading Report"
  );

  return await pdf.save();
}

export async function buildDiagnosticReportPdfBytes(
  report: Record<string, any>
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts: FontSet = {
    reg: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };

  const syllabusMaps = await loadSyllabusTopicMapFromDb();
  const cur = new PageCursor(pdf, fonts);
  const studentName = String(report.student_name || "Student");
  const candNum = String(report.candidate_number || "-");
  const paperTitle = String(report.paper_title || "Pearson Edexcel IAL Statistics S1");
  const paperCode = String(report.paper_code || "WST01/01");
  const subTime = String(report.submission_time || "N/A");
  const totalAwarded = Number(report.total_marks_awarded ?? 0);
  const totalAvailable = Number(report.total_marks_available ?? 75);
  const pct = String(
    report.percentage ||
      (totalAvailable > 0 ? `${Math.round((totalAwarded / totalAvailable) * 100)}%` : "0%")
  );
  const grade = String(report.grade || "U");
  const gradeTitle = String(report.grade_title || "Official Grade");
  const isIncomplete = Boolean(report.is_incomplete);

  const gradeColor = isIncomplete
    ? hexRgb("#f59e0b")
    : grade === "A*" || grade === "A"
    ? hexRgb("#10b981")
    : grade === "B"
    ? hexRgb("#3b82f6")
    : grade === "C" || grade === "D"
    ? hexRgb("#f59e0b")
    : hexRgb("#ef4444");

  // Top Banner + Grade Box
  const bannerH = 48;
  cur.page.drawText("MarkWise Examiner Studio", {
    x: MARGIN_X,
    y: cur.y - 18,
    size: 18,
    font: fonts.bold,
    color: C_NAVY,
  });
  cur.page.drawText("EXAMINATION DIAGNOSTIC REPORT", {
    x: MARGIN_X,
    y: cur.y - 31,
    size: 7.5,
    font: fonts.bold,
    color: C_MUTED,
  });

  const gBoxW = 103;
  drawBox(cur.page, MARGIN_X + CONTENT_W - gBoxW, cur.y, gBoxW, bannerH, gradeColor);
  const gDisp = isIncomplete ? "INCOMPLETE" : sanitizeWinAnsi(grade);
  const gSz = isIncomplete ? 11 : 22;
  const gw = fonts.bold.widthOfTextAtSize(gDisp, gSz);
  cur.page.drawText(gDisp, {
    x: MARGIN_X + CONTENT_W - gBoxW + (gBoxW - gw) / 2,
    y: cur.y - 26,
    size: gSz,
    font: fonts.bold,
    color: C_WHITE,
  });
  const gtW = fonts.reg.widthOfTextAtSize(sanitizeWinAnsi(gradeTitle), 7);
  cur.page.drawText(sanitizeWinAnsi(gradeTitle), {
    x: MARGIN_X + CONTENT_W - gBoxW + (gBoxW - gtW) / 2,
    y: cur.y - 40,
    size: 7,
    font: fonts.reg,
    color: C_WHITE,
  });
  cur.y -= bannerH + 10;

  // Candidate Meta Table
  const metaW = [90, 170, 90, 173.28];
  const metaRows = [
    ["Candidate Name:", studentName, "Total Score:", `${totalAwarded} / ${totalAvailable} (${pct})`],
    ["Candidate No:", candNum, "Subject / Unit:", `${paperCode} - ${paperTitle}`],
    ["Session / Date:", "May 2025 Series", "Audited On:", subTime],
  ];
  const metaRowH = 20;
  for (const mr of metaRows) {
    let mx = MARGIN_X;
    mr.forEach((cell, ci) => {
      const isLbl = ci === 0 || ci === 2;
      drawBox(cur.page, mx, cur.y, metaW[ci], metaRowH, C_BG_LIGHT, C_GRID);
      const txt = sanitizeWinAnsi(cell).slice(0, 34);
      cur.page.drawText(txt, {
        x: mx + 6,
        y: cur.y - 13,
        size: 8.5,
        font: isLbl || (ci === 3 && mr === metaRows[0]) ? fonts.bold : fonts.reg,
        color: C_BODY,
      });
      mx += metaW[ci];
    });
    cur.y -= metaRowH;
  }
  cur.y -= 14;

  // Executive Question Scorecard
  cur.page.drawText("Executive Question Scorecard", {
    x: MARGIN_X,
    y: cur.y - 12,
    size: 12,
    font: fonts.bold,
    color: C_SLATE_DARK,
  });
  cur.y -= 20;

  const scW = [35, 215, 55, 50, 55, 113.28];
  const scHeaders = ["Q#", "Syllabus Chapter", "Score", "Max", "Yield", "Performance"];
  const scRowH = 19;
  let sx = MARGIN_X;
  scHeaders.forEach((h, i) => {
    drawBox(cur.page, sx, cur.y, scW[i], scRowH, C_BG_SUBHEAD, C_BORDER);
    cur.page.drawText(h, {
      x: sx + 6,
      y: cur.y - 13,
      size: 8.5,
      font: fonts.bold,
      color: C_BODY,
    });
    sx += scW[i];
  });
  cur.y -= scRowH;

  const rawQuestions: any[] = Array.isArray(report.questions) ? report.questions : [];
  const questions = rawQuestions
    .map((q, i) => normalizeQuestionData(q, i, paperCode, syllabusMaps))
    .sort((a, b) => a.question_number - b.question_number);

  for (const q of questions) {
    cur.ensureSpace(scRowH);
    const yPct = q.total_marks > 0 ? Math.round((q.marks_awarded / q.total_marks) * 100) : 0;
    const perf = q.is_failed
      ? "FAILED"
      : yPct >= 85
      ? "Mastered"
      : yPct >= 60
      ? "Developing"
      : "Needs Review";
    const vals = [
      `Q${q.question_number}`,
      q.chapter_title.slice(0, 38),
      String(q.marks_awarded),
      String(q.total_marks),
      q.is_failed ? "-" : `${yPct}%`,
      perf,
    ];
    let vx = MARGIN_X;
    vals.forEach((v, i) => {
      drawBox(cur.page, vx, cur.y, scW[i], scRowH, C_WHITE, C_GRID);
      cur.page.drawText(sanitizeWinAnsi(v), {
        x: vx + 6,
        y: cur.y - 13,
        size: 8.5,
        font: i === 0 || i === 5 ? fonts.bold : fonts.reg,
        color: C_BODY,
      });
      vx += scW[i];
    });
    cur.y -= scRowH;
  }
  // Page 1: 3-Column Mistake Classification Table (Blank Questions | Wrong Procedure | Silly Mistakes)
  const blankRefs: string[] = [];
  const wrongProcRefs: string[] = [];
  const sillyRefs: string[] = [];

  for (const q of questions) {
    for (const p of q.parts) {
      if (p.marks_available <= 0 || p.marks_awarded >= p.marks_available) continue;
      const ref = `Q${q.question_number}${p.part_label}`;
      const ansLow = p.student_answer.toLowerCase();
      const workLow = p.working_summary.toLowerCase();
      const isBlank =
        p.marks_awarded === 0 &&
        (ansLow === "" || ansLow === "not attempted" || ansLow === "none" || ansLow === "blank") &&
        (workLow === "" || workLow.includes("no handwritten work") || workLow.includes("not attempted"));

      if (isBlank) {
        blankRefs.push(ref);
      } else {
        const lostMethod = p.mark_points.some(
          (mp) => !mp.awarded && /^(d?m|ddm)/i.test(mp.code)
        );
        const fbLow = `${p.examiner_feedback} ${p.mark_points.map((m) => m.reason).join(" ")}`.toLowerCase();
        const looksWrongProc =
          lostMethod ||
          (p.marks_awarded === 0 && /incorrect formula|wrong method|should be used|invalid method/i.test(fbLow));
        if (looksWrongProc) {
          wrongProcRefs.push(ref);
        } else {
          sillyRefs.push(ref);
        }
      }
    }
  }

  const errColW = CONTENT_W / 3;
  const errHeadH = 20;
  const errCols = [
    {
      title: `Blank Questions (${blankRefs.length})`,
      body: blankRefs.length > 0 ? blankRefs.join(", ") : "None",
      headBg: C_BG_SUBHEAD,
      bodyBg: C_BG_LIGHT,
      titleColor: C_BODY,
    },
    {
      title: `Wrong Procedure (${wrongProcRefs.length})`,
      body: wrongProcRefs.length > 0 ? wrongProcRefs.join(", ") : "None",
      headBg: C_BG_ROSE,
      bodyBg: C_WHITE,
      titleColor: C_TEXT_ROSE,
    },
    {
      title: `Silly Mistakes (${sillyRefs.length})`,
      body: sillyRefs.length > 0 ? sillyRefs.join(", ") : "None",
      headBg: C_BG_AMBER,
      bodyBg: C_WHITE,
      titleColor: C_AMBER_TEXT,
    },
  ];

  const wrappedErrCols = errCols.map((c) => wrapText(c.body, fonts.reg, 8.2, errColW - 12));
  const maxErrLines = Math.max(1, ...wrappedErrCols.map((l) => l.length));
  const errBodyH = Math.max(26, maxErrLines * 11.5 + 12);

  cur.ensureSpace(22 + errHeadH + errBodyH + 10);
  cur.page.drawText("Error Category Overview", {
    x: MARGIN_X,
    y: cur.y - 12,
    size: 11.5,
    font: fonts.bold,
    color: C_SLATE_DARK,
  });
  cur.y -= 20;

  errCols.forEach((col, ci) => {
    const xPos = MARGIN_X + ci * errColW;
    drawBox(cur.page, xPos, cur.y, errColW, errHeadH, col.headBg, C_BORDER);
    cur.page.drawText(sanitizeWinAnsi(col.title), {
      x: xPos + 6,
      y: cur.y - 13,
      size: 8.3,
      font: fonts.bold,
      color: col.titleColor,
    });
    drawBox(cur.page, xPos, cur.y - errHeadH, errColW, errBodyH, col.bodyBg, C_GRID);
    let ey = cur.y - errHeadH - 12;
    for (const ln of wrappedErrCols[ci]) {
      cur.page.drawText(ln, {
        x: xPos + 6,
        y: ey,
        size: 8.2,
        font: fonts.reg,
        color: C_BODY,
      });
      ey -= 11.5;
    }
  });
  cur.y -= errHeadH + errBodyH + 14;

  renderAuditAndInsights(cur, report, true, syllabusMaps);

  stampHeaderAndFooter(
    cur.pages,
    fonts,
    `MarkWise Examination Diagnostic - ${paperTitle}`,
    "Confidential - Pearson Edexcel IAL Mathematics Auto-Grading Report"
  );

  return await pdf.save();
}

export async function buildParentReportPdfBytes(
  report: Record<string, any>,
  teacherFeedback?: string | null
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts: FontSet = {
    reg: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };

  const page = pdf.addPage([A4_W, A4_H]);
  let y = A4_H - MARGIN_TOP;

  const studentName = sanitizeWinAnsi(report.student_name || "Student");
  const candidateNo = sanitizeWinAnsi(report.candidate_number || "N/A");
  const paperTitle = sanitizeWinAnsi(report.paper_title || "Examination Paper");
  const paperCode = sanitizeWinAnsi(report.paper_code || "WST01");
  const subDate = sanitizeWinAnsi(report.submission_time || "N/A");
  const awarded = Number(report.total_marks_awarded || 0);
  const avail = Math.max(1, Number(report.total_marks_available || 75));
  const pct = sanitizeWinAnsi(report.percentage || `${Math.round((awarded / avail) * 100)}%`);
  const grade = sanitizeWinAnsi(report.grade || "N/A");

  // Header Banner
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 56,
    width: CONTENT_W,
    height: 56,
    color: C_NAVY,
  });
  page.drawText("MarkWise Parent Progress Summary", {
    x: MARGIN_X + 16,
    y: y - 24,
    size: 16,
    font: fonts.bold,
    color: C_WHITE,
  });
  page.drawText(`${paperTitle} (${paperCode})`, {
    x: MARGIN_X + 16,
    y: y - 42,
    size: 9.5,
    font: fonts.reg,
    color: hexRgb("#cbd5e1"),
  });
  y -= 72;

  // Student Info + Score Summary Strip
  const boxW = (CONTENT_W - 18) / 4;
  const cards = [
    { label: "STUDENT", val: studentName, sub: `Candidate: ${candidateNo}` },
    { label: "SCORE", val: `${awarded} / ${avail}`, sub: `Submitted: ${subDate}` },
    { label: "PERCENTAGE", val: pct, sub: "Overall Attainment" },
    { label: "EST. GRADE", val: grade, sub: "MarkWise Assessment" },
  ];

  cards.forEach((c, idx) => {
    const xPos = MARGIN_X + idx * (boxW + 6);
    drawBox(page, xPos, y, boxW, 52, C_BG_LIGHT, C_BORDER);
    page.drawText(c.label, {
      x: xPos + 10,
      y: y - 14,
      size: 7.2,
      font: fonts.bold,
      color: C_MUTED,
    });
    page.drawText(sanitizeWinAnsi(c.val).slice(0, 18), {
      x: xPos + 10,
      y: y - 31,
      size: 12.5,
      font: fonts.bold,
      color: C_NAVY,
    });
    page.drawText(sanitizeWinAnsi(c.sub).slice(0, 22), {
      x: xPos + 10,
      y: y - 44,
      size: 7,
      font: fonts.reg,
      color: C_MUTED,
    });
  });
  y -= 70;

  // Question Breakdown Compact Table
  const questions: any[] = Array.isArray(report.questions) ? report.questions : [];
  if (questions.length > 0) {
    page.drawText("Question Performance Breakdown", {
      x: MARGIN_X,
      y: y - 12,
      size: 11,
      font: fonts.bold,
      color: C_SLATE_DARK,
    });
    y -= 20;

    const colQ = 64;
    const colTopic = 220;
    const colScore = 76;
    const colNote = CONTENT_W - colQ - colTopic - colScore;

    drawBox(page, MARGIN_X, y, CONTENT_W, 20, C_BG_HEAD, C_BORDER);
    page.drawText("Question", { x: MARGIN_X + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Topic / Skill", { x: MARGIN_X + colQ + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Score", { x: MARGIN_X + colQ + colTopic + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Summary", { x: MARGIN_X + colQ + colTopic + colScore + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    y -= 20;

    for (const q of questions.slice(0, 12)) {
      if (y < MARGIN_BOTTOM + 140) break;
      const qAwarded = Number(q.marks_awarded ?? q.awarded ?? 0);
      const qAvail = Math.max(1, Number(q.marks_available ?? q.total_marks ?? 1));
      const rowBg = qAwarded >= qAvail ? C_BG_GREEN : qAwarded === 0 ? C_BG_ROSE : C_BG_AMBER;
      const scoreColor = qAwarded >= qAvail ? C_TEXT_GREEN : qAwarded === 0 ? C_TEXT_ROSE : C_AMBER_TEXT;

      drawBox(page, MARGIN_X, y, CONTENT_W, 20, rowBg, C_GRID);
      page.drawText(sanitizeWinAnsi(`Q${q.question_number ?? q.q_num ?? "?"}`), {
        x: MARGIN_X + 8,
        y: y - 13,
        size: 8.2,
        font: fonts.bold,
        color: C_NAVY,
      });
      page.drawText(sanitizeWinAnsi(q.topic || q.title || "Problem Solving").slice(0, 38), {
        x: MARGIN_X + colQ + 8,
        y: y - 13,
        size: 8,
        font: fonts.reg,
        color: C_BODY,
      });
      page.drawText(`${qAwarded} / ${qAvail}`, {
        x: MARGIN_X + colQ + colTopic + 8,
        y: y - 13,
        size: 8.2,
        font: fonts.bold,
        color: scoreColor,
      });
      const statusText =
        qAwarded >= qAvail
          ? "Full marks achieved"
          : qAwarded === 0
          ? "Needs review"
          : "Partial credit";
      page.drawText(statusText, {
        x: MARGIN_X + colQ + colTopic + colScore + 8,
        y: y - 13,
        size: 8,
        font: fonts.reg,
        color: C_BODY,
      });
      y -= 20;
    }
    y -= 16;
  }

  // Strengths & Focus Areas
  const strengths = sanitizeWinAnsi(
    report.overall_strengths ||
      report.strengths ||
      "Demonstrates foundational understanding of core methods."
  );
  const focus = sanitizeWinAnsi(
    report.areas_for_improvement ||
      report.weaknesses ||
      report.overall_feedback ||
      "Review lost marks in the full diagnostic report and practice similar past-paper questions."
  );

  const halfW = (CONTENT_W - 10) / 2;
  const sLines = wrapText(strengths, fonts.reg, 8.5, halfW - 20).slice(0, 6);
  const fLines = wrapText(focus, fonts.reg, 8.5, halfW - 20).slice(0, 6);
  const cardH = Math.max(70, Math.max(sLines.length, fLines.length) * 12 + 34);

  if (y - cardH > MARGIN_BOTTOM + 70) {
    drawBox(page, MARGIN_X, y, halfW, cardH, C_BG_GREEN, C_GRID);
    page.drawText("Key Strengths", { x: MARGIN_X + 10, y: y - 16, size: 9, font: fonts.bold, color: C_TEXT_GREEN });
    sLines.forEach((ln, i) => {
      page.drawText(ln, { x: MARGIN_X + 10, y: y - 32 - i * 12, size: 8.5, font: fonts.reg, color: C_BODY });
    });

    drawBox(page, MARGIN_X + halfW + 10, y, halfW, cardH, C_BG_AMBER, C_GRID);
    page.drawText("Priority Focus Areas", { x: MARGIN_X + halfW + 20, y: y - 16, size: 9, font: fonts.bold, color: C_AMBER_TEXT });
    fLines.forEach((ln, i) => {
      page.drawText(ln, { x: MARGIN_X + halfW + 20, y: y - 32 - i * 12, size: 8.5, font: fonts.reg, color: C_BODY });
    });
    y -= cardH + 16;
  }

  // Teacher Feedback Box
  const fbText = sanitizeWinAnsi(
    teacherFeedback ||
      report.teacher_feedback ||
      "No additional teacher notes added yet."
  );
  const fbLines = wrapText(fbText, fonts.reg, 8.8, CONTENT_W - 24).slice(0, 5);
  const fbH = Math.max(54, fbLines.length * 12.5 + 32);
  if (y - fbH > MARGIN_BOTTOM) {
    drawBox(page, MARGIN_X, y, CONTENT_W, fbH, C_BG_SUBHEAD, C_BORDER);
    page.drawText("Teacher Note for Parents", {
      x: MARGIN_X + 12,
      y: y - 16,
      size: 9,
      font: fonts.bold,
      color: C_NAVY,
    });
    fbLines.forEach((ln, i) => {
      page.drawText(ln, {
        x: MARGIN_X + 12,
        y: y - 32 - i * 12.5,
        size: 8.8,
        font: fonts.reg,
        color: C_BODY,
      });
    });
  }

  stampHeaderAndFooter(
    [page],
    fonts,
    `MarkWise Parent Summary - ${studentName}`,
    "Generated by MarkWise Assessment Platform"
  );

  return await pdf.save();
}

export async function buildStudentProgressPdfBytes(payload: Record<string, any>): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts: FontSet = {
    reg: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };

  const page = pdf.addPage([A4_W, A4_H]);
  let y = A4_H - MARGIN_TOP;

  const studentName = sanitizeWinAnsi(payload.student_name || "Student");
  const candNum = sanitizeWinAnsi(payload.candidate_number || "N/A");
  const cohortName = sanitizeWinAnsi(payload.cohort_name || "All Cohorts");
  const avgPct = Number(payload.average_pct ?? 0);
  const trendLabel = sanitizeWinAnsi(payload.trend_label || "Steady");
  const repeatedCount = Number(payload.repeated_count ?? 0);
  const conqueredCount = Number(payload.conquered_count ?? 0);
  const reports: any[] = Array.isArray(payload.reports) ? payload.reports : [];

  // Header Banner
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 56,
    width: CONTENT_W,
    height: 56,
    color: C_NAVY,
  });
  page.drawText("MarkWise Student Progress Summary", {
    x: MARGIN_X + 16,
    y: y - 24,
    size: 16,
    font: fonts.bold,
    color: C_WHITE,
  });
  page.drawText(`${studentName} (#${candNum}) · ${cohortName}`, {
    x: MARGIN_X + 16,
    y: y - 42,
    size: 9.5,
    font: fonts.reg,
    color: hexRgb("#cbd5e1"),
  });
  y -= 72;

  // KPI Strip
  const boxW = (CONTENT_W - 18) / 4;
  const kpis = [
    { label: "AVERAGE SCORE", val: `${avgPct}%`, sub: `Trend: ${trendLabel}` },
    { label: "ASSESSMENTS", val: `${reports.length}`, sub: "Graded submissions" },
    { label: "REPEATED MISTAKES", val: `${repeatedCount}`, sub: "Needs practice" },
    { label: "CONQUERED", val: `${conqueredCount}`, sub: "Resolved skills" },
  ];
  kpis.forEach((k, idx) => {
    const xPos = MARGIN_X + idx * (boxW + 6);
    drawBox(page, xPos, y, boxW, 50, C_BG_LIGHT, C_BORDER);
    page.drawText(k.label, { x: xPos + 10, y: y - 14, size: 7, font: fonts.bold, color: C_MUTED });
    page.drawText(sanitizeWinAnsi(k.val), { x: xPos + 10, y: y - 30, size: 13, font: fonts.bold, color: C_NAVY });
    page.drawText(sanitizeWinAnsi(k.sub).slice(0, 22), { x: xPos + 10, y: y - 43, size: 7, font: fonts.reg, color: C_MUTED });
  });
  y -= 68;

  if (reports.length > 0) {
    page.drawText("Assessment History", {
      x: MARGIN_X,
      y: y - 12,
      size: 11,
      font: fonts.bold,
      color: C_SLATE_DARK,
    });
    y -= 20;

    const colTitle = 220;
    const colType = 95;
    const colScore = 85;
    const colGrade = 55;

    drawBox(page, MARGIN_X, y, CONTENT_W, 20, C_BG_HEAD, C_BORDER);
    page.drawText("Assessment", { x: MARGIN_X + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Type", { x: MARGIN_X + colTitle + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Score", { x: MARGIN_X + colTitle + colType + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Grade", { x: MARGIN_X + colTitle + colType + colScore + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    page.drawText("Date", { x: MARGIN_X + colTitle + colType + colScore + colGrade + 8, y: y - 13, size: 8, font: fonts.bold, color: C_NAVY });
    y -= 20;

    for (const r of reports.slice(0, 22)) {
      if (y < MARGIN_BOTTOM + 30) break;
      drawBox(page, MARGIN_X, y, CONTENT_W, 20, C_WHITE, C_GRID);
      page.drawText(sanitizeWinAnsi(r.title || "Assessment").slice(0, 38), {
        x: MARGIN_X + 8,
        y: y - 13,
        size: 8,
        font: fonts.reg,
        color: C_BODY,
      });
      page.drawText(sanitizeWinAnsi(r.type || "Task").slice(0, 16), {
        x: MARGIN_X + colTitle + 8,
        y: y - 13,
        size: 8,
        font: fonts.reg,
        color: C_MUTED,
      });
      page.drawText(sanitizeWinAnsi(`${r.awarded ?? 0}/${r.available ?? 75} (${r.percentage || "0%"})`), {
        x: MARGIN_X + colTitle + colType + 8,
        y: y - 13,
        size: 8,
        font: fonts.bold,
        color: C_NAVY,
      });
      page.drawText(sanitizeWinAnsi(r.grade || "-"), {
        x: MARGIN_X + colTitle + colType + colScore + 8,
        y: y - 13,
        size: 8,
        font: fonts.bold,
        color: C_BLUE,
      });
      page.drawText(sanitizeWinAnsi(r.date || "-").slice(0, 12), {
        x: MARGIN_X + colTitle + colType + colScore + colGrade + 8,
        y: y - 13,
        size: 7.5,
        font: fonts.reg,
        color: C_MUTED,
      });
      y -= 20;
    }
  }

  stampHeaderAndFooter(
    [page],
    fonts,
    `MarkWise Student Progress - ${studentName}`,
    "Generated by MarkWise Assessment Platform"
  );

  return await pdf.save();
}
