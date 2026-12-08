import { eq, and } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { teacherCohorts, users } from "@/lib/db/schema";
import { buildCohortFolderName } from "@/lib/server/storage";

export async function resolveCohortSlugById(cohortId: string): Promise<string> {
  try {
    const rows = await withDbRetry(async () => {
      return await db
        .select({
          cohortName: teacherCohorts.name,
          teacherId: teacherCohorts.teacher_id,
          teacherName: users.full_name,
        })
        .from(teacherCohorts)
        .leftJoin(users, eq(teacherCohorts.teacher_id, users.id))
        .where(eq(teacherCohorts.id, cohortId))
        .limit(1);
    });
    if (rows.length > 0) {
      return buildCohortFolderName(
        rows[0].cohortName,
        rows[0].teacherName,
        rows[0].teacherId
      );
    }
  } catch {
    // fallback below
  }
  return buildCohortFolderName(cohortId, "teacher", "0000");
}

export async function resolveTeacherCohortSlug(
  teacherId: string,
  subjectCode?: string | null
): Promise<string> {
  try {
    const rows = await withDbRetry(async () => {
      const base = db
        .select({
          cohortName: teacherCohorts.name,
          teacherId: teacherCohorts.teacher_id,
          teacherName: users.full_name,
        })
        .from(teacherCohorts)
        .leftJoin(users, eq(teacherCohorts.teacher_id, users.id));

      if (subjectCode) {
        const matched = await base
          .where(
            and(
              eq(teacherCohorts.teacher_id, teacherId),
              eq(teacherCohorts.subject_code, subjectCode)
            )
          )
          .limit(1);
        if (matched.length > 0) return matched;
      }
      return await base
        .where(eq(teacherCohorts.teacher_id, teacherId))
        .limit(1);
    });

    if (rows.length > 0) {
      return buildCohortFolderName(
        rows[0].cohortName,
        rows[0].teacherName,
        rows[0].teacherId
      );
    }

    const uRows = await withDbRetry(async () => {
      return await db
        .select({ fullName: users.full_name })
        .from(users)
        .where(eq(users.id, teacherId))
        .limit(1);
    });
    return buildCohortFolderName(
      subjectCode || "General",
      uRows[0]?.fullName || "teacher",
      teacherId
    );
  } catch {
    return buildCohortFolderName(subjectCode || "General", "teacher", teacherId);
  }
}
