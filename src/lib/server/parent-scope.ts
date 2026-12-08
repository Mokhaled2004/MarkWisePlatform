import { and, eq, inArray } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { parentStudentLinks, teacherStudentLinks } from "@/lib/db/schema";

export async function getParentActiveStudentIds(parentId: string): Promise<string[]> {
  const rows = await withDbRetry(async () => {
    return await db
      .select({ studentId: parentStudentLinks.student_id })
      .from(parentStudentLinks)
      .where(
        and(
          eq(parentStudentLinks.parent_id, parentId),
          eq(parentStudentLinks.status, "active")
        )
      );
  });
  return Array.from(new Set(rows.map((r) => r.studentId).filter(Boolean)));
}

export async function getParentEnrolledScope(parentId: string): Promise<{
  studentIds: string[];
  cohortIds: string[];
  teacherIds: string[];
}> {
  const studentIds = await getParentActiveStudentIds(parentId);
  if (studentIds.length === 0) {
    return { studentIds: [], cohortIds: [], teacherIds: [] };
  }

  const links = await withDbRetry(async () => {
    return await db
      .select({
        cohortId: teacherStudentLinks.cohort_id,
        teacherId: teacherStudentLinks.teacher_id,
      })
      .from(teacherStudentLinks)
      .where(inArray(teacherStudentLinks.student_id, studentIds));
  });

  const cohortIds = Array.from(
    new Set(links.map((l) => l.cohortId).filter((id): id is string => Boolean(id)))
  );
  const teacherIds = Array.from(new Set(links.map((l) => l.teacherId).filter(Boolean)));

  return { studentIds, cohortIds, teacherIds };
}
