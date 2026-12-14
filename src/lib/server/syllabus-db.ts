import { neon } from "@neondatabase/serverless";
import { formatChapterLabel, type SyllabusLookupMaps, type SyllabusSpecEntry } from "@/lib/syllabus-lookup";

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedOfficial: { expiresAt: number; specMap: Record<string, SyllabusSpecEntry>; chapterMap: Record<string, string> } | null = null;
const cachedCustomByTeacher = new Map<string, { expiresAt: number; customChapterMap: Record<string, string> }>();

/**
 * Loads official `syllabus_chapters` and (optionally) teacher's `teacher_custom_chapters`
 * from Neon DB with a 5-minute in-memory TTL cache.
 */
export async function loadSyllabusTopicMapFromDb(
  teacherId?: string | null
): Promise<SyllabusLookupMaps | null> {
  const now = Date.now();
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;

  try {
    const sql = neon(dbUrl);

    let specMap: Record<string, SyllabusSpecEntry>;
    let chapterMap: Record<string, string>;

    if (cachedOfficial && cachedOfficial.expiresAt > now) {
      specMap = cachedOfficial.specMap;
      chapterMap = cachedOfficial.chapterMap;
    } else {
      const rows = (await sql.query(
        "SELECT subject_code, chapter_number, chapter_title, topics FROM syllabus_chapters"
      )) as unknown as Array<{
        subject_code: string;
        chapter_number: string;
        chapter_title: string;
        topics: Array<{ spec_ref?: string; point?: string }> | null;
      }>;

      specMap = {};
      chapterMap = {};

      for (const row of rows) {
        const unit = String(row.subject_code || "").trim().toUpperCase();
        const chNum = String(row.chapter_number || "").trim();
        const chNumDigits = chNum.match(/\d+/)?.[0] || chNum;
        const chTitle = String(row.chapter_title || "").trim();
        const formattedChap = formatChapterLabel(chNumDigits, chTitle);
        if (unit && chNumDigits && chTitle) {
          chapterMap[`${unit}:${chNumDigits}`] = formattedChap;
        }
        const topics = Array.isArray(row.topics) ? row.topics : [];
        for (const t of topics) {
          const ref = String(t?.spec_ref || "").trim().toUpperCase();
          const point = String(t?.point || "").trim();
          if (ref && (point || chTitle)) {
            specMap[ref] = { chapter: formattedChap, point };
          }
        }
      }
      cachedOfficial = { expiresAt: now + CACHE_TTL_MS, specMap, chapterMap };
    }

    const teacherKey = String(teacherId || "__ALL__").trim();
    let customChapterMap: Record<string, string> = {};
    const cachedCust = cachedCustomByTeacher.get(teacherKey);
    if (cachedCust && cachedCust.expiresAt > now) {
      customChapterMap = cachedCust.customChapterMap;
    } else {
      const custRows = (teacherId
        ? await sql.query(
            `SELECT subject_code, chapter_number, chapter_title, parent_unit_number, selected_topics
             FROM teacher_custom_chapters
             WHERE teacher_id = $1
             ORDER BY order_index ASC, created_at ASC`,
            [teacherId]
          )
        : await sql.query(
            `SELECT subject_code, chapter_number, chapter_title, parent_unit_number, selected_topics
             FROM teacher_custom_chapters
             ORDER BY order_index ASC, created_at ASC`
          ).catch(() => [])) as Array<{
        subject_code: string;
        chapter_number: string;
        chapter_title: string;
        parent_unit_number: string;
        selected_topics: unknown;
      }>;

      for (const cc of custRows) {
        const unit = String(cc.subject_code || "").trim().toUpperCase();
        const title = formatChapterLabel(cc.chapter_number, cc.chapter_title);
        const rawParentNum = String(cc.parent_unit_number || "").trim();
        const parentNum = rawParentNum.match(/\d+/)?.[0] || rawParentNum;
        if (!title) continue;
        const selected = Array.isArray(cc.selected_topics) ? cc.selected_topics : [];
        if (selected.length > 0) {
          for (const rawRef of selected) {
            const refStr = String(rawRef || "").trim().toUpperCase();
            const ref = refStr.match(/^([A-Z0-9]+:\d+(?:\.\d+)?)/)?.[1] || refStr;
            if (ref) customChapterMap[ref] = title;
          }
        } else if (unit && parentNum) {
          customChapterMap[`${unit}:${parentNum}`] = title;
        }
      }
      cachedCustomByTeacher.set(teacherKey, { expiresAt: now + CACHE_TTL_MS, customChapterMap });
    }

    return { specMap, chapterMap, customChapterMap };
  } catch {
    return null;
  }
}

