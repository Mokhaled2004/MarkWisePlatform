import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments, studentSubmissions } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import { getParentActiveStudentIds } from "@/lib/server/parent-scope";

export interface AuthContext {
  userId: string;
  role: string;
}

export function getBearerAuth(request: Request): AuthContext | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
  if (!payload?.sub) return null;
  return {
    userId: payload.sub,
    role: payload.role || "teacher",
  };
}

export async function canAccessSubmission(
  auth: AuthContext,
  submission: { user_id?: string | null; teacher_id?: string | null }
): Promise<boolean> {
  if (auth.role === "student") {
    return Boolean(submission.user_id && submission.user_id === auth.userId);
  }
  if (auth.role === "parent") {
    if (!submission.user_id) return false;
    const childIds = await getParentActiveStudentIds(auth.userId);
    return childIds.includes(submission.user_id);
  }
  // Teachers / admins
  return Boolean(submission.teacher_id && submission.teacher_id === auth.userId);
}

export async function authorizeSubmissionById(
  request: Request,
  submissionId: string
): Promise<{ ok: true; auth: AuthContext } | { ok: false; status: number; error: string }> {
  const auth = getBearerAuth(request);
  if (!auth) {
    return { ok: false, status: 401, error: "Authentication required." };
  }

  const rows = await withDbRetry(async () => {
    return await db
      .select({
        user_id: studentSubmissions.user_id,
        teacher_id: assignments.teacher_id,
      })
      .from(studentSubmissions)
      .leftJoin(assignments, eq(studentSubmissions.assignment_id, assignments.id))
      .where(eq(studentSubmissions.id, submissionId))
      .limit(1);
  });

  if (rows.length === 0) {
    return { ok: false, status: 404, error: "Submission not found." };
  }

  const allowed = await canAccessSubmission(auth, rows[0]);
  if (!allowed) {
    return { ok: false, status: 403, error: "You do not have access to this submission." };
  }

  return { ok: true, auth };
}
