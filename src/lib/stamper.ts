import qrcode from "qrcode-generator";

export type StampStyle = "studio" | "classic" | "double" | "seal" | "minimal";
export type StampPosition = "top-right" | "top-center" | "top-left" | "bottom-right" | "custom";
export type QrMode = "vcard" | "wa" | "none";
export type CommentTheme = "cream" | "white" | "rose" | "blue" | "mint";
export type CommentFont = "hand" | "neat" | "cursive" | "printed";

export interface StampConfig {
  enabled: boolean;
  style: StampStyle;
  headerText: string;
  subText: string;
  color: string;
  wornEffect: boolean;
  showDate: boolean;
  showGrade: boolean;
  position: StampPosition;
  customX: number; // 0..1 normalized
  customY: number; // 0..1 normalized
  sizePct: number; // 18..65
  opacityPct: number; // 40..100
  angleDeg: number; // -15..15
  topGapMm: number;
  sideGapMm: number;
  // Teacher & QR Code
  teacherName: string;
  teacherMobile: string;
  teacherWhatsApp: string;
  teacherEmail: string;
  qrMode: QrMode;
  // Comment Card Style
  commentTheme: CommentTheme;
  commentFont: CommentFont;
  commentFontSize: number; // 7..15
  commentCardWidth: number; // 180..400
}

export interface StampValues {
  marks: string | number;
  total: string | number;
  grade: string;
  dateStr?: string;
}

export const DEFAULT_STAMP_CONFIG: StampConfig = {
  enabled: true,
  style: "studio",
  headerText: "MARKWISE GRADED",
  subText: "Verified Assessment",
  color: "#d0101c",
  wornEffect: true,
  showDate: true,
  showGrade: true,
  position: "top-right",
  customX: 0.74,
  customY: 0.12,
  sizePct: 44,
  opacityPct: 92,
  angleDeg: -2,
  topGapMm: 5,
  sideGapMm: 10,
  teacherName: "",
  teacherMobile: "",
  teacherWhatsApp: "",
  teacherEmail: "",
  qrMode: "vcard",
  commentTheme: "cream",
  commentFont: "hand",
  commentFontSize: 10,
  commentCardWidth: 265,
};

const STORAGE_KEY = "markwise_stamp_config_v2";

export function loadStampConfig(): StampConfig {
  if (typeof window === "undefined") return DEFAULT_STAMP_CONFIG;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem("markwise_stamp_config_v1");
    if (!raw) return DEFAULT_STAMP_CONFIG;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STAMP_CONFIG, ...parsed };
  } catch {
    return DEFAULT_STAMP_CONFIG;
  }
}

export function saveStampConfig(config: StampConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function buildTeacherQrText(config: StampConfig): string {
  if (config.qrMode === "none") return "";
  const name = (config.teacherName || "").trim();
  const mobile = (config.teacherMobile || "").trim();
  const wa = (config.teacherWhatsApp || "").trim();
  const email = (config.teacherEmail || "").trim();

  if (config.qrMode === "wa" && (wa || mobile)) {
    let digits = (wa || mobile).replace(/\D/g, "").replace(/^00/, "");
    if (/^01\d{9}$/.test(digits)) digits = "2" + digits;
    return digits ? `https://wa.me/${digits}` : "";
  }

  if (!(name || mobile || wa || email)) return "";
  const esc = (s: string) => s.replace(/([\\;,])/g, "\\$1");
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    name ? `N:${esc(name)};;;;` : "",
    name ? `FN:${esc(name)}` : "",
    mobile ? `TEL;TYPE=CELL:${mobile}` : "",
    wa && wa !== mobile ? `TEL;TYPE=WhatsApp:${wa}` : "",
    email ? `EMAIL:${esc(email)}` : "",
    wa ? `NOTE:WhatsApp ${esc(wa)}` : "",
    "END:VCARD",
  ]
    .filter(Boolean)
    .join("\n");
}

function fitTextCenter(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxW: number,
  baseSize: number,
  family: string,
  weight = 800
) {
  if (!text) return;
  let size = baseSize;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
    size -= 0.5;
  } while (size > 4);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

function applyDistress(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seedInit = 31,
  density = 0.11
) {
  let s = seedInit * 9301 + 49297;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  const count = Math.round(width * height * density);
  for (let i = 0; i < count; i++) {
    const r = rnd() < 0.94 ? rnd() * 0.52 + 0.18 : rnd() * 1.45 + 0.45;
    ctx.globalAlpha = 0.52 + rnd() * 0.48;
    ctx.beginPath();
    ctx.arc(rnd() * width, rnd() * height, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWhatsappIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ink: string
) {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = r * 0.2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.75, cy + r * 0.45);
  ctx.lineTo(cx - r, cy + r);
  ctx.lineTo(cx - r * 0.4, cy + r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.translate(cx, cy);
  ctx.scale(r / 12, r / 12);
  ctx.fill(
    new Path2D(
      "M-5-5c1-1 2-1 2.5 0l1.5 3c0 1-1.5 1.5-1 2.5 1 1.7 2.5 3 4 3.5 1 .3 1.5-1.5 2.5-1.2l3 1.6c.3 2-1.5 3-3 3C-1 7.4-7 1-6.6-2.5z"
    )
  );
  ctx.restore();
}

function getStudioLogicalSize(config: StampConfig): { w: number; h: number } {
  const qt = buildTeacherQrText(config);
  const name = (config.teacherName || "").trim();
  const phone = (config.teacherWhatsApp || config.teacherMobile || "").trim();
  const H = 76;
  const qrW = qt ? H : 0;
  const gap = qt ? 6 : 0;
  const nameW = name || phone ? 108 : 0;
  const marksW = 92;
  const gradeW = config.showGrade ? 62 : 0;
  const boxW = nameW + marksW + gradeW + 12;
  return { w: qrW + gap + boxW, h: H };
}

export function getStampDimensions(configOrStyle: StampConfig | StampStyle): {
  width: number;
  height: number;
} {
  if (typeof configOrStyle === "string") {
    if (configOrStyle === "seal") return { width: 520, height: 520 };
    if (configOrStyle === "studio") return { width: 880, height: 260 };
    return { width: 880, height: 400 };
  }
  if (configOrStyle.style === "studio") {
    const { w, h } = getStudioLogicalSize(configOrStyle);
    return { width: w * 3, height: h * 3 };
  }
  if (configOrStyle.style === "seal") return { width: 520, height: 520 };
  return { width: 880, height: 400 };
}

export function renderStampPng(config: StampConfig, values: StampValues): string {
  if (typeof document === "undefined") return "";
  const ink = config.color || "#d0101c";
  const marksText =
    values.marks !== "" && values.marks !== undefined && values.marks !== null
      ? values.total !== "" && values.total !== undefined && values.total !== null
        ? `${values.marks}/${values.total}`
        : String(values.marks)
      : "—";
  const gradeStr = (values.grade || "—").toString().trim().toUpperCase();

  if (config.style === "studio") {
    const scale = 3.5;
    const qt = buildTeacherQrText(config);
    const name = (config.teacherName || "").trim();
    const phone = (config.teacherWhatsApp || config.teacherMobile || "").trim();
    const H = 76;
    const qrW = qt ? H : 0;
    const gap = qt ? 6 : 0;
    const nameW = name || phone ? 108 : 0;
    const marksW = 92;
    const gradeW = config.showGrade ? 62 : 0;
    const boxW = nameW + marksW + gradeW + 12;
    const W = qrW + gap + boxW;

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(W * scale);
    canvas.height = Math.ceil(H * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.scale(scale, scale);

    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    const HEAVY = "'Archivo Black', 'Arial Black', system-ui, sans-serif";
    const HAND = "'Caveat', 'Kalam', 'Segoe Script', cursive";
    const bx = qrW + gap;

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(bx + 2, 2, boxW - 4, H - 4, 11);
    ctx.stroke();

    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx + 6, 6, boxW - 12, H - 12, 7);
    ctx.stroke();

    let cx = bx + 6;
    if (nameW) {
      const words = name.split(/\s+/).filter(Boolean);
      const half = Math.ceil(words.length / 2);
      const ls =
        words.length > 1
          ? [words.slice(0, half).join(" "), words.slice(half).join(" ")]
          : words;
      const top = phone
        ? ls.length > 1
          ? [19, 35]
          : [28]
        : ls.length > 1
        ? [28, 49]
        : [H / 2];
      ls.forEach((l, i) => fitTextCenter(ctx, l, cx + nameW / 2, top[i], nameW - 10, 16, HEAVY, 900));
      if (phone) {
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(cx + 5, 49, nameW - 10, 17, 6);
        ctx.stroke();
        drawWhatsappIcon(ctx, cx + 16, 57.5, 5.2, ink);
        fitTextCenter(ctx, phone, cx + 25 + (nameW - 31) / 2, 58, nameW - 33, 10, HEAVY, 800);
      }
      cx += nameW;
    }

    const drawCell = (w: number, title: string, value: string, size: number) => {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cx + 3, 10, w - 6, H - 20, 6);
      ctx.stroke();
      fitTextCenter(ctx, title, cx + w / 2, 21, w - 14, 12.5, HEAVY, 900);
      ctx.beginPath();
      ctx.moveTo(cx + 9, 29.5);
      ctx.lineTo(cx + w - 9, 29.5);
      ctx.stroke();
      fitTextCenter(ctx, value, cx + w / 2, 49.5, w - 12, size, HAND, 700);
      cx += w;
    };

    drawCell(marksW, "Marks", marksText, 32);
    if (config.showGrade) {
      drawCell(gradeW, "Grade", gradeStr, 36);
    }

    if (config.wornEffect) {
      applyDistress(ctx, W, H, 31, 0.11);
    }

    // Draw crisp QR code AFTER distress pass so it always scans reliably
    if (qt) {
      if (qrcode.stringToBytesFuncs?.["UTF-8"]) {
        qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
      }
      const qr = qrcode(0, "M");
      qr.addData(qt);
      qr.make();
      const n = qr.getModuleCount();
      const cellS = (H - 8) / n;

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(0, 0, H, H, 8);
      ctx.fill();

      ctx.lineWidth = 1.6;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.roundRect(0.9, 0.9, H - 1.8, H - 1.8, 8);
      ctx.stroke();

      ctx.fillStyle = ink;
      for (let r = 0; r < n; r++) {
        for (let k = 0; k < n; k++) {
          if (qr.isDark(r, k)) {
            ctx.fillRect(4 + k * cellS, 4 + r * cellS, cellS + 0.05, cellS + 0.05);
          }
        }
      }
    }

    return canvas.toDataURL("image/png");
  }

  // Legacy classic / double / seal / minimal frames
  const { width, height } = getStampDimensions(config);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const dateStr =
    values.dateStr ||
    new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const header = (config.headerText || "MARKWISE GRADED").trim().toUpperCase();
  const sub = (config.subText || "").trim();

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  if (config.style === "seal") {
    const cx = width / 2;
    const cy = height / 2;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 238, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 216, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 175, cy - 68);
    ctx.lineTo(cx + 175, cy - 68);
    ctx.moveTo(cx - 175, cy + 74);
    ctx.lineTo(cx + 175, cy + 74);
    ctx.stroke();

    fitTextCenter(ctx, header, cx, cy - 115, 290, 34, "system-ui, sans-serif", 800);
    fitTextCenter(
      ctx,
      config.showGrade ? `${marksText}  •  ${gradeStr}` : marksText,
      cx,
      cy + 4,
      330,
      82,
      "Georgia, serif",
      900
    );
    const footerLine = config.showDate ? `${sub ? sub + " · " : ""}${dateStr}` : sub;
    if (footerLine) {
      fitTextCenter(ctx, footerLine, cx, cy + 118, 290, 24, "system-ui, sans-serif", 700);
    }
  } else {
    const pad = 18;
    const w = width - pad * 2;
    const h = height - pad * 2;
    const radius = config.style === "minimal" ? 36 : 20;

    ctx.lineWidth = config.style === "minimal" ? 8 : 11;
    ctx.beginPath();
    ctx.roundRect(pad, pad, w, h, radius);
    ctx.stroke();

    if (config.style === "double") {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(pad + 14, pad + 14, w - 28, h - 28, 12);
      ctx.stroke();
    }

    const innerPad = config.style === "double" ? pad + 14 : pad;
    const headerBottom = innerPad + 86;
    const footerTop = height - innerPad - 54;
    const splitX = config.showGrade
      ? innerPad + (width - innerPad * 2) * 0.62
      : width - innerPad;

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(innerPad, headerBottom);
    ctx.lineTo(width - innerPad, headerBottom);
    ctx.stroke();

    fitTextCenter(ctx, header, width / 2, innerPad + 44, width - innerPad * 2 - 48, 38, "system-ui, sans-serif", 900);

    if (config.showGrade) {
      ctx.beginPath();
      ctx.moveTo(splitX, headerBottom);
      ctx.lineTo(splitX, footerTop);
      ctx.stroke();
    }

    ctx.font = "800 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MARKS", (innerPad + splitX) / 2, headerBottom + 26);
    if (config.showGrade) {
      ctx.fillText("GRADE", (splitX + width - innerPad) / 2, headerBottom + 26);
    }

    const bodyCenterY = (headerBottom + 36 + footerTop) / 2 + 4;
    fitTextCenter(ctx, marksText, (innerPad + splitX) / 2, bodyCenterY, splitX - innerPad - 40, 108, "Georgia, serif", 900);
    if (config.showGrade) {
      fitTextCenter(ctx, gradeStr, (splitX + width - innerPad) / 2, bodyCenterY, width - innerPad - splitX - 36, 114, "Georgia, serif", 900);
    }

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(innerPad, footerTop);
    ctx.lineTo(width - innerPad, footerTop);
    ctx.stroke();

    const footerLine = config.showDate ? `${sub ? sub + "   •   " : ""}${dateStr}` : sub;
    if (footerLine) {
      fitTextCenter(ctx, footerLine.toUpperCase(), width / 2, (footerTop + height - innerPad) / 2, width - innerPad * 2 - 48, 22, "system-ui, sans-serif", 700);
    }
  }

  if (config.wornEffect) {
    applyDistress(ctx, width, height, 7, 0.008);
  }

  return canvas.toDataURL("image/png");
}

export async function applyStampToPdfBytes(
  pdfBytes: ArrayBuffer | Uint8Array,
  config: StampConfig,
  values: StampValues,
  pageNumber = 1
): Promise<Uint8Array> {
  const { PDFDocument, degrees, BlendMode } = await import("pdf-lib");
  const pngDataUrl = renderStampPng(config, values);
  if (!pngDataUrl) return pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  const pdf = await PDFDocument.load(pdfBytes);
  const pages = pdf.getPages();
  if (pages.length === 0) return pdf.save();

  const targetIdx = Math.min(Math.max(0, pageNumber - 1), pages.length - 1);
  const page = pages[targetIdx];
  const { width: vw, height: vh } = page.getSize();

  const img = await pdf.embedPng(pngDataUrl);
  const { width: sw, height: sh } = getStampDimensions(config);
  const ratio = sh / sw;

  const angleRad = (config.angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angleRad));
  const sin = Math.abs(Math.sin(angleRad));

  let w = (vw * config.sizePct) / 100;
  w = Math.min(w, vw / (cos + ratio * sin), vh / (sin + ratio * cos));
  const h = w * ratio;
  const bw = w * cos + h * sin;
  const bh = w * sin + h * cos;

  const MM_TO_PT = 72 / 25.4;
  const topGap = config.topGapMm * MM_TO_PT;
  const sideGap = config.sideGapMm * MM_TO_PT;

  let cx = vw - sideGap - bw / 2;
  let cyTop = topGap + bh / 2;

  if (config.position === "top-left") {
    cx = sideGap + bw / 2;
  } else if (config.position === "top-center") {
    cx = vw / 2;
  } else if (config.position === "bottom-right") {
    cx = vw - sideGap - bw / 2;
    cyTop = vh - topGap - bh / 2;
  } else if (config.position === "custom") {
    cx = config.customX * vw;
    cyTop = config.customY * vh;
  }

  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const finalCx = clamp(cx, bw / 2, vw - bw / 2);
  const finalCyTop = clamp(cyTop, bh / 2, vh - bh / 2);

  const px = finalCx;
  const py = vh - finalCyTop;

  const deg = -config.angleDeg;
  const a = (deg * Math.PI) / 180;

  page.drawImage(img, {
    x: px - ((w / 2) * Math.cos(a) - (h / 2) * Math.sin(a)),
    y: py - ((w / 2) * Math.sin(a) + (h / 2) * Math.cos(a)),
    width: w,
    height: h,
    rotate: degrees(deg),
    opacity: config.opacityPct / 100,
    blendMode: config.style === "studio" && buildTeacherQrText(config) ? BlendMode.Normal : BlendMode.Multiply,
  });

  return pdf.save();
}
