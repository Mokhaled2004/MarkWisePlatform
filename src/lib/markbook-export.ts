import * as XLSX from "xlsx";
import { getEffectiveScore, normalizeReportQuestion, type InsightsSubmissionLike } from "@/lib/grading-insights";

export interface ExportableSubmission extends InsightsSubmissionLike {
  percentage: string;
  grade: string;
  created_at: string;
  is_late?: boolean;
}

function buildMarkbookRows(items: ExportableSubmission[]): {
  headers: string[];
  rows: Array<Record<string, string | number>>;
} {
  const qNumbersSet = new Set<number>();
  for (const it of items) {
    const qs = Array.isArray(it.report_data?.questions) ? it.report_data!.questions : [];
    for (const rawQ of qs) {
      const n = normalizeReportQuestion(rawQ);
      if (n.questionNumber > 0) qNumbersSet.add(n.questionNumber);
    }
  }
  const qNumbers = Array.from(qNumbersSet).sort((a, b) => a - b);

  const headers = [
    "Student",
    "Candidate #",
    "Status",
    "Late",
    ...qNumbers.map((q) => `Q${q}`),
    "Total Awarded",
    "Total Available",
    "Percentage",
    "Grade",
    "Submitted At",
  ];

  const rows = items.map((it) => {
    const qs = Array.isArray(it.report_data?.questions) ? it.report_data!.questions : [];
    const byQ = new Map<number, number>();
    for (const rawQ of qs) {
      const n = normalizeReportQuestion(rawQ);
      if (n.questionNumber > 0) byQ.set(n.questionNumber, n.marksAwarded);
    }

    const row: Record<string, string | number> = {
      Student: it.student_name,
      "Candidate #": it.candidate_number || "",
      Status: it.submission_status,
      Late: it.is_late ? "Yes" : "No",
    };
    for (const qn of qNumbers) {
      row[`Q${qn}`] = it.submission_status === "PENDING_GRADING" ? "" : byQ.get(qn) ?? "";
    }
    row["Total Awarded"] = it.submission_status === "PENDING_GRADING" ? "" : getEffectiveScore(it);
    row["Total Available"] = it.total_marks_available;
    row["Percentage"] = it.submission_status === "PENDING_GRADING" ? "" : it.percentage;
    row["Grade"] = it.submission_status === "PENDING_GRADING" ? "" : it.grade;
    row["Submitted At"] = it.created_at ? new Date(it.created_at).toLocaleString() : "";
    return row;
  });

  return { headers, rows };
}

function sanitizeFileSlug(title: string): string {
  return (title || "markbook")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "markbook";
}

export function exportMarkbookCsv(title: string, items: ExportableSubmission[]): void {
  const { headers, rows } = buildMarkbookRows(items);
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csvLines = [
    headers.map(esc).join(","),
    ...rows.map((r) => headers.map((h) => esc(r[h] ?? "")).join(",")),
  ];
  const blob = new Blob([csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFileSlug(title)}_markbook.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportMarkbookXlsx(title: string, items: ExportableSubmission[]): void {
  const { headers, rows } = buildMarkbookRows(items);
  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Markbook");
  XLSX.writeFile(wb, `${sanitizeFileSlug(title)}_markbook.xlsx`);
}
