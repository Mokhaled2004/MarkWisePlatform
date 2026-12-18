import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import type { SyllabusChapterDetail } from "@/lib/syllabusData";

export async function GET(request: Request) {
  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 500 });
    }

    const { searchParams } = new URL(request.url);
    const subjectParam = (searchParams.get("subject_code") || "").trim().toUpperCase();
    const unitCodesParam = (searchParams.get("unit_codes") || "").trim();
    if (!subjectParam) {
      return NextResponse.json({ error: "subject_code is required." }, { status: 400 });
    }

    const sql = neon(dbUrl);

    let targetCodes: string[] = unitCodesParam
      .split(",")
      .map((u) => u.trim().toUpperCase())
      .filter(Boolean);

    if (targetCodes.length === 0) {
      const unitRows = (await sql
        .query(
          "SELECT unit_code FROM curriculum_units WHERE UPPER(subject_code) = $1 ORDER BY sort_order ASC",
          [subjectParam]
        )
        .catch(() => [])) as Array<{ unit_code?: string }>;
      const fromUnits = unitRows
        .map((r) => String(r.unit_code || "").trim().toUpperCase())
        .filter(Boolean);
      targetCodes = Array.from(new Set([subjectParam, ...fromUnits]));
    }

    const [dbRows, subjectRows, paperRows, unitMetaRows] = await Promise.all([
      sql.query(
        "SELECT id, subject_code, chapter_number, chapter_title, topics, points, order_index FROM syllabus_chapters WHERE UPPER(subject_code) = ANY($1) ORDER BY subject_code ASC, order_index ASC",
        [targetCodes]
      ) as unknown as Promise<
        Array<{
          id: string;
          subject_code: string;
          chapter_number: string;
          chapter_title: string;
          topics?: Array<{
            spec_ref?: string;
            point?: string;
            guidance?: string;
            sow?: string | null;
          }>;
          points?: Array<{
            spec_ref?: string;
            point?: string;
            guidance?: string;
            sow?: string | null;
          }>;
          order_index: number;
        }>
      >,
      sql.query(
        "SELECT code, name, board, qualification, total_marks, duration_minutes, paper_configs, description FROM curriculum_subjects WHERE UPPER(code) = $1 LIMIT 1",
        [subjectParam]
      ).catch(() => []) as Promise<Array<Record<string, unknown>>>,
      sql.query(
        "SELECT subject_title, board, qualification, total_marks, duration_minutes FROM exam_papers WHERE UPPER(unit_code) = $1 OR UPPER(subject_code) = $1 LIMIT 1",
        [subjectParam]
      ).catch(() => []) as Promise<Array<Record<string, unknown>>>,
      sql.query(
        "SELECT unit_code, short_label, total_marks, duration_minutes FROM curriculum_units WHERE UPPER(subject_code) = $1 ORDER BY sort_order ASC",
        [subjectParam]
      ).catch(() => []) as Promise<Array<Record<string, unknown>>>,
    ]);

    const chapters: SyllabusChapterDetail[] = dbRows.map((row) => {
      const dbTopics =
        Array.isArray(row.points) && row.points.length > 0
          ? row.points
          : Array.isArray(row.topics)
          ? row.topics
          : [];
      const subtopics = dbTopics
        .map((t) =>
          t.spec_ref && t.point
            ? `${t.spec_ref} — ${t.point}`
            : t.point || t.spec_ref || ""
        )
        .filter(Boolean);
      const specReferences = dbTopics.map((t) => t.spec_ref || "").filter(Boolean);
      const learningObjectives = dbTopics
        .map((t) => (t.guidance ? `${t.point}: ${t.guidance}` : t.point || ""))
        .filter(Boolean);
      const subUnits = dbTopics.map((t, idx) => ({
        code: t.spec_ref || `${row.chapter_number}.${idx + 1}`,
        title: t.point || t.spec_ref || `Topic ${idx + 1}`,
        hours: 0,
        specRefs: t.spec_ref ? [t.spec_ref] : [],
        objectives: t.guidance ? [t.guidance] : [],
      }));
      const summaryPoints = dbTopics
        .map((t) => t.point || "")
        .filter(Boolean)
        .slice(0, 3)
        .join("; ");

      return {
        id: row.id,
        subjectCode: row.subject_code,
        chapterNumber: row.chapter_number,
        title: row.chapter_title,
        description: summaryPoints || `Official specification unit for ${row.chapter_title}.`,
        subtopics,
        specReferences,
        keywords: [],
        learningObjectives,
        teachingNotes: [],
        examinerTips: [],
        subUnits,
      };
    });

    const OFFICIAL_SUBJECT_TITLES: Record<string, string> = {
      WST01: "Statistics 1",
      WST02: "Statistics 2",
      WMA11: "Pure Mathematics 1",
      WMA12: "Pure Mathematics 2",
      WMA13: "Pure Mathematics 3",
      WMA14: "Pure Mathematics 4",
      WME01: "Mechanics 1",
      WME02: "Mechanics 2",
    };

    const sub = subjectRows[0];
    const pap = paperRows[0];
    const selectedUnitFilter = unitCodesParam
      .split(",")
      .map((u) => u.trim().toUpperCase())
      .filter(Boolean);
    const filteredUnitMeta =
      selectedUnitFilter.length > 0
        ? unitMetaRows.filter((u) =>
            selectedUnitFilter.includes(String(u.unit_code || "").trim().toUpperCase())
          )
        : unitMetaRows;
    const rawConfigs = Array.isArray(sub?.paper_configs)
      ? (sub.paper_configs as Array<Record<string, unknown>>)
      : [];
    const paperPills =
      filteredUnitMeta.length > 0
        ? filteredUnitMeta.map((u) => ({
            label: String(u.short_label || u.unit_code || "Unit"),
            totalMarks: Number(u.total_marks ?? 75),
            durationMinutes: Number(u.duration_minutes ?? 90),
          }))
        : rawConfigs.length > 0
        ? rawConfigs.map((c, idx) => ({
            label: String(c.label || `P${c.paperNumber ?? idx + 1}`),
            totalMarks: Number(c.totalMarks ?? c.total_marks ?? 75),
            durationMinutes: Number(c.durationMinutes ?? c.duration_minutes ?? 90),
          }))
        : [];
    const subjectInfo = {
      name: String(sub?.name || OFFICIAL_SUBJECT_TITLES[subjectParam] || `${subjectParam} Syllabus`),
      board: String(sub?.board || pap?.board || "Edexcel / Cambridge"),
      qualification: String(sub?.qualification || pap?.qualification || "Official Specification"),
      totalMarks: Number(sub?.total_marks ?? pap?.total_marks ?? 75),
      durationMinutes: Number(sub?.duration_minutes ?? pap?.duration_minutes ?? 90),
      paperPills,
      description: String(
        sub?.description || `Syllabus units and topic specifications for ${subjectParam}.`
      ),
    };

    return NextResponse.json({
      subject_code: subjectParam,
      subject: subjectInfo,
      chapters,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load syllabus chapters.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
