import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export interface SubjectUnitOption {
  unit_code: string;
  short_label: string;
  name: string;
  papers_count: number;
}

export interface GradingVariantOption {
  code: string;
  label: string;
  scale: string;
}

export interface MainSubjectOption {
  code: string;
  name: string;
  board: string;
  qualification: string;
  grading_variants?: GradingVariantOption[];
  units: SubjectUnitOption[];
}

export async function GET() {
  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return NextResponse.json(
        { subjects: [], error: "DATABASE_URL is not configured." },
        { status: 500 }
      );
    }
    const sql = neon(dbUrl);

    const [subRows, unitRows, paperRows] = await Promise.all([
      sql`
        SELECT code, name, board, qualification, grading_variants
        FROM curriculum_subjects
        ORDER BY code ASC
      `.catch(() => []),
      sql`
        SELECT subject_code, unit_code, short_label, name, sort_order
        FROM curriculum_units
        ORDER BY subject_code ASC, sort_order ASC, unit_code ASC
      `.catch(() => []),
      sql`
        SELECT
          UPPER(subject_code) AS subject_code,
          UPPER(COALESCE(NULLIF(unit_code, ''), subject_code)) AS unit_code,
          MAX(subject_title) AS subject_title,
          MAX(board) AS board,
          MAX(qualification) AS qualification,
          COUNT(*)::int AS papers_count
        FROM exam_papers
        GROUP BY UPPER(subject_code), UPPER(COALESCE(NULLIF(unit_code, ''), subject_code))
        ORDER BY subject_code ASC, unit_code ASC
      `.catch(() => []),
    ]);

    const byCode = new Map<string, MainSubjectOption>();
    const unitToParent = new Map<string, string>([
      ["WST01", "YMA01"],
      ["WST02", "YMA01"],
      ["WST03", "YMA01"],
      ["WMA11", "YMA01"],
      ["WMA12", "YMA01"],
      ["WMA13", "YMA01"],
      ["WMA14", "YMA01"],
      ["WME01", "YMA01"],
      ["WME02", "YMA01"],
      ["WME03", "YMA01"],
      ["WDM11", "YMA01"],
    ]);

    for (const s of subRows as Array<Record<string, unknown>>) {
      const code = String(s.code || "").trim().toUpperCase();
      if (!code) continue;
      const rawVariants = Array.isArray(s.grading_variants)
        ? s.grading_variants
            .map((v: unknown) => {
              const obj = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
              const vCode = String(obj.code || "").trim();
              const vLabel = String(obj.label || "").trim();
              const vScale = String(obj.scale || "").trim();
              return vCode && vScale ? { code: vCode, label: vLabel || `${vCode} (${vScale})`, scale: vScale } : null;
            })
            .filter((v: GradingVariantOption | null): v is GradingVariantOption => v !== null)
        : [];
      byCode.set(code, {
        code,
        name: String(s.name || code),
        board: String(s.board || ""),
        qualification: String(s.qualification || ""),
        grading_variants: rawVariants,
        units: [],
      });
    }

    // Attach defined units from curriculum_units
    for (const u of unitRows as Array<Record<string, unknown>>) {
      const subjectCode = String(u.subject_code || "").trim().toUpperCase();
      const unitCode = String(u.unit_code || "").trim().toUpperCase();
      if (!subjectCode || !unitCode) continue;
      unitToParent.set(unitCode, subjectCode);
      const parent = byCode.get(subjectCode);
      if (!parent) continue;
      if (!parent.units.some((existing) => existing.unit_code === unitCode)) {
        parent.units.push({
          unit_code: unitCode,
          short_label: String(u.short_label || unitCode),
          name: String(u.name || unitCode),
          papers_count: 0,
        });
      }
    }

    // Merge paper counts and any subjects/units that exist in exam_papers but not yet in curriculum_subjects/units
    for (const p of paperRows as Array<Record<string, unknown>>) {
      const rawSubjectCode = String(p.subject_code || "").trim().toUpperCase();
      const rawUnitCode = String(p.unit_code || rawSubjectCode).trim().toUpperCase();
      const subjectCode = unitToParent.get(rawSubjectCode) || rawSubjectCode;
      const unitCode = rawUnitCode || rawSubjectCode;
      const count = Number(p.papers_count ?? 0);
      if (!subjectCode) continue;

      let parent = byCode.get(subjectCode);
      if (!parent) {
        parent = {
          code: subjectCode,
          name: String(p.subject_title || subjectCode),
          board: String(p.board || ""),
          qualification: String(p.qualification || ""),
          units: [],
        };
        byCode.set(subjectCode, parent);
      }

      const existingUnit = parent.units.find((u) => u.unit_code === unitCode);
      if (existingUnit) {
        existingUnit.papers_count += count;
      } else if (unitCode !== subjectCode) {
        parent.units.push({
          unit_code: unitCode,
          short_label: unitCode,
          name: unitCode,
          papers_count: count,
        });
      }
    }

    const subjects = Array.from(byCode.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
    return NextResponse.json({ subjects });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load subjects.";
    return NextResponse.json({ subjects: [], error: message }, { status: 500 });
  }
}
