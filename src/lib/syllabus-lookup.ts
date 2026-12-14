// Resolves specification section numbers (e.g. WST01:3.4) to human-readable
// chapter/subsection names using Neon DB data (teacher_custom_chapters & syllabus_chapters).

export interface SyllabusSpecEntry {
  chapter: string;
  point: string;
}


export interface SyllabusLookupMaps {
  specMap: Record<string, SyllabusSpecEntry>;
  chapterMap: Record<string, string>;
  customChapterMap?: Record<string, string>;
}

/**
 * Formats a chapter/subchapter number + title cleanly, e.g.
 * ("Chapter 3", "Probability") -> "Chapter 3: Probability"
 * ("3", "Probability") -> "Chapter 3: Probability"
 */
export function formatChapterLabel(
  chapterNumber: string | number | null | undefined,
  title: string | null | undefined
): string {
  const cleanTitle = String(title ?? "").trim();
  const rawNum = String(chapterNumber ?? "").trim();
  if (!cleanTitle) return rawNum;
  if (!rawNum) return cleanTitle;
  const labelNum = /^\d+$/.test(rawNum) ? `Chapter ${rawNum}` : rawNum;
  if (cleanTitle.toLowerCase().startsWith(labelNum.toLowerCase())) {
    return cleanTitle;
  }
  return `${labelNum}: ${cleanTitle}`;
}

/**
 * Builds `SyllabusLookupMaps` from `/api/syllabus` and `/api/syllabus/custom` responses.
 */
export function buildSyllabusLookupMapsFromApi(
  officialChapters: Array<{
    chapterNumber?: string | number;
    title?: string;
    subUnits?: Array<{ code?: string; title?: string; specRefs?: string[] }>;
  }>,
  customChapters: Array<{
    subject_code?: string;
    chapter_number?: string | number;
    chapter_title?: string;
    parent_unit_number?: string | number;
    selected_topics?: unknown;
  }>,
  subjectCode: string
): SyllabusLookupMaps {
  const unit = String(subjectCode || "").trim().toUpperCase();
  const specMap: Record<string, SyllabusSpecEntry> = {};
  const chapterMap: Record<string, string> = {};
  const customChapterMap: Record<string, string> = {};

  for (const ch of officialChapters || []) {
    const chNum = String(ch.chapterNumber ?? "").trim();
    const chTitle = String(ch.title ?? "").trim();
    const chNumDigits = chNum.match(/\d+/)?.[0] || chNum;
    if (unit && chNumDigits && chTitle) {
      chapterMap[`${unit}:${chNumDigits}`] = formatChapterLabel(chNumDigits, chTitle);
    }
    for (const su of ch.subUnits || []) {
      const point = String(su.title ?? "").trim();
      const refs = Array.isArray(su.specRefs) && su.specRefs.length > 0
        ? su.specRefs
        : su.code
        ? [su.code]
        : [];
      for (const r of refs) {
        const ref = String(r || "").trim().toUpperCase();
        if (ref && (point || chTitle)) {
          specMap[ref] = { chapter: formatChapterLabel(chNumDigits, chTitle), point };
        }
      }
    }
  }

  for (const cc of customChapters || []) {
    const ccUnit = String(cc.subject_code || unit).trim().toUpperCase();
    const ccTitle = formatChapterLabel(cc.chapter_number, cc.chapter_title);
    const rawParentNum = String(cc.parent_unit_number ?? "").trim();
    const parentNum = rawParentNum.match(/\d+/)?.[0] || rawParentNum;
    if (!ccTitle) continue;

    const selected = Array.isArray(cc.selected_topics) ? cc.selected_topics : [];
    if (selected.length > 0) {
      for (const rawRef of selected) {
        const refStr = String(rawRef || "").trim().toUpperCase();
        const ref = refStr.match(/^([A-Z0-9]+:\d+(?:\.\d+)?)/)?.[1] || refStr;
        if (ref) customChapterMap[ref] = ccTitle;
      }
    } else if (ccUnit && parentNum) {
      // Empty selected_topics means "Mapped to full parent unit"
      customChapterMap[`${ccUnit}:${parentNum}`] = ccTitle;
    }
  }

  return { specMap, chapterMap, customChapterMap };
}

/**
 * Resolves a raw chapter_title / topic_tag (e.g. "WST01:3.4" or "3.4")
 * to its human-readable name with chapter/subchapter number.
 * Priority:
 *  1. Teacher's custom chapters ("My Chapter Distribution") in Neon if mapped -> e.g. "Chapter 3: Probability"
 *  2. Official syllabus subsection name (with subchapter number, e.g. "3.4: Sum and product laws") or chapter name in Neon
 *  3. Static official syllabus fallback
 *  4. Original string if already human-readable or unknown
 */
export function resolveSyllabusTopicName(
  rawTopic: string | null | undefined,
  subjectCode?: string | null,
  overrideMaps?: SyllabusLookupMaps | null
): string {
  const trimmed = String(rawTopic ?? "").trim();
  if (!trimmed) return "";

  const upper = trimmed.toUpperCase();
  const unit = String(subjectCode ?? "").trim().toUpperCase();
  const normalizedCode =
    unit && /^\d+(\.\d+)?$/.test(trimmed) ? `${unit}:${trimmed}` : upper;

  // 1. Check custom chapters ("My Chapters") first
  const customMap = overrideMaps?.customChapterMap;
  if (customMap) {
    if (customMap[normalizedCode]) return customMap[normalizedCode];
    const parentMatch = normalizedCode.match(/^([A-Z0-9]+:\d+)\.\d+$/);
    if (parentMatch && customMap[parentMatch[1]]) {
      return customMap[parentMatch[1]];
    }
  }

  const subNum = normalizedCode.match(/:(\d+\.\d+)$/)?.[1];

  const lookup = (specMap: Record<string, SyllabusSpecEntry>, chapMap: Record<string, string>): string | null => {
    const direct = specMap[normalizedCode];
    if (direct) {
      if (direct.point) {
        return subNum ? `${subNum}: ${direct.point}` : direct.point;
      }
      return direct.chapter || trimmed;
    }

    const directChap = chapMap[normalizedCode];
    if (directChap) {
      return /^\s*chapter\b/i.test(directChap)
        ? directChap
        : formatChapterLabel(normalizedCode.split(":")[1], directChap);
    }

    return null;
  };

  // 2. Check Neon official syllabus_chapters
  if (overrideMaps) {
    const fromDb = lookup(overrideMaps.specMap, overrideMaps.chapterMap);
    if (fromDb) return fromDb;
  }

  return trimmed;
}

const _clientSyllabusCache = new Map<string, { expiresAt: number; maps: SyllabusLookupMaps }>();

/**
 * Client-side helper: loads both official syllabus (`/api/syllabus`) and
 * teacher custom chapters (`/api/syllabus/custom`) from Neon, cached for 5 minutes.
 */
export async function fetchSyllabusLookupMaps(
  subjectCode: string
): Promise<SyllabusLookupMaps | null> {
  if (typeof window === "undefined") return null;
  const unit = String(subjectCode || "WST01").trim().toUpperCase();
  const cached = _clientSyllabusCache.get(unit);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.maps;
  }

  try {
    const token = window.localStorage.getItem("access_token");
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const [offRes, custRes] = await Promise.all([
      fetch(`/api/syllabus?subject_code=${encodeURIComponent(unit)}`, {
        signal: AbortSignal.timeout(10000),
      }),
      fetch(`/api/syllabus/custom?subject_code=${encodeURIComponent(unit)}`, {
        headers,
        signal: AbortSignal.timeout(10000),
      }),
    ]);

    const offJson = offRes.ok ? await offRes.json() : { chapters: [] };
    const custJson = custRes.ok ? await custRes.json() : { chapters: [] };

    const maps = buildSyllabusLookupMapsFromApi(
      Array.isArray(offJson?.chapters) ? offJson.chapters : [],
      Array.isArray(custJson?.chapters) ? custJson.chapters : [],
      unit
    );
    _clientSyllabusCache.set(unit, { expiresAt: Date.now() + 5 * 60 * 1000, maps });
    return maps;
  } catch {
    return null;
  }
}
