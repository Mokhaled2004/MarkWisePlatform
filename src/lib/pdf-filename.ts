/**
 * Sanitizes a segment for use in a downloaded PDF filename.
 */
function sanitizeSegment(value: string | null | undefined, fallback: string): string {
  const cleaned = (value || "")
    .trim()
    .replace(/[\\/:*?"<>|\s()[\]{}]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+|[._]+$/g, "");
  return cleaned || fallback;
}

/**
 * Builds a descriptive PDF filename containing the student's name, the solved paper/assignment, and document type.
 * Example: `mo.67_Statistics_S1_June_2025_Marked_Paper.pdf`
 */
export function buildPdfFileName(
  studentName: string | null | undefined,
  assignmentTitle: string | null | undefined,
  docType: string,
  ext = "pdf"
): string {
  const student = sanitizeSegment(studentName, "Student");
  const title = sanitizeSegment(assignmentTitle, "Paper");
  const kind = sanitizeSegment(docType, "Report");
  const safeExt = ext.replace(/^\.+/, "").toLowerCase() || "pdf";
  return `${student}_${title}_${kind}.${safeExt}`;
}
