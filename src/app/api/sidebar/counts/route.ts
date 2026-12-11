import { NextResponse } from "next/server";
import { eq, and, isNull, sql, SQL } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cohortId = searchParams.get("cohort_id");

    const authHeader = request.headers.get("authorization");
    let teacherId: string | null = null;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
      if (payload?.sub) {
        teacherId = payload.sub;
      }
    }

    if (!teacherId) {
      return NextResponse.json({ counts: {} }, { status: 401 });
    }

    const baseConditions: SQL[] = [];
    if (teacherId) {
      baseConditions.push(eq(assignments.teacher_id, teacherId));
    }
    if (cohortId) {
      baseConditions.push(eq(assignments.cohort_id, cohortId));
    }

    const [pendingRow, reviewRow, unmappedRow] = await withDbRetry(async () => {
      return await Promise.all([
        // 1. Grading Queue: submissions waiting to be graded
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(studentSubmissions)
          .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
          .where(and(...baseConditions, eq(studentSubmissions.submission_status, "PENDING_GRADING"))),

        // 2. Reports: AI-graded submissions waiting for teacher review
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(studentSubmissions)
          .innerJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
          .where(and(...baseConditions, eq(studentSubmissions.submission_status, "AI_GRADED"))),

        // 3. Classified & Pastpapers: Past Paper assignments not yet mapped to a saved paper
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(assignments)
          .where(
            and(
              ...baseConditions,
              eq(assignments.type, "pastpaper"),
              isNull(assignments.paper_id)
            )
          ),
      ]);
    });

    return NextResponse.json({
      counts: {
        "grading-queue": pendingRow[0]?.count ?? 0,
        reports: reviewRow[0]?.count ?? 0,
        classified: unmappedRow[0]?.count ?? 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load sidebar counts.";
    return NextResponse.json({ counts: {}, error: message }, { status: 200 });
  }
}
