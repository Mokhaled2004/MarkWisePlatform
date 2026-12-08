import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { assignments } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";
import {
  saveCohortResourceFile,
  saveResourceFile,
  getAssignmentCategory,
  buildEntityFolderName,
  getMimeType,
} from "@/lib/server/storage";
import {
  resolveCohortSlugById,
  resolveTeacherCohortSlug,
} from "@/lib/server/cohort-paths";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const payload = token ? verifyToken(token) : null;

    if (payload && payload.role !== "teacher" && payload.role !== "admin") {
      return NextResponse.json({ error: "Only teachers can upload resources." }, { status: 403 });
    }

    const form = await request.formData();
    const file = form.get("file");
    const scopeRaw = String(form.get("scope") || "assignments");
    const scope = scopeRaw === "syllabus" ? "syllabus" : "assignments";
    const ownerId = String(form.get("owner_id") || "general").trim() || "general";
    const cohortId = String(form.get("cohort_id") || "").trim();
    const assignmentType = String(form.get("assignment_type") || "").trim();
    const ownerTitle = String(form.get("owner_title") || "").trim();
    const subjectCode = String(form.get("subject_code") || "").trim();
    const customTitle = String(form.get("title") || "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || getMimeType(file.name);

    let relativeKey: string;
    let resolvedCohortId = cohortId;
    let resolvedType = assignmentType;
    let resolvedTitle = ownerTitle;

    // If ownerId looks like an assignment ID and cohortId wasn't passed, look it up
    if (scope === "assignments" && ownerId.startsWith("asg_") && !resolvedCohortId) {
      try {
        const rows = await withDbRetry(async () => {
          return await db
            .select({
              cohort_id: assignments.cohort_id,
              type: assignments.type,
              title: assignments.title,
            })
            .from(assignments)
            .where(eq(assignments.id, ownerId))
            .limit(1);
        });
        if (rows.length > 0) {
          resolvedCohortId = rows[0].cohort_id;
          resolvedType = rows[0].type;
          resolvedTitle = rows[0].title;
        }
      } catch {
        // ignore lookup failure
      }
    }

    if (scope === "syllabus" && payload?.sub) {
      const cohortSlug = await resolveTeacherCohortSlug(payload.sub, subjectCode || ownerId);
      const ownerSlug = buildEntityFolderName(ownerId, resolvedTitle || undefined);
      relativeKey = await saveCohortResourceFile({
        cohortSlug,
        category: "syllabus_units",
        ownerSlug,
        subjectCode: subjectCode || ownerId,
        filename: file.name || "resource.pdf",
        bytes,
        contentType,
      });
    } else if (resolvedCohortId) {
      const cohortSlug = await resolveCohortSlugById(resolvedCohortId);
      const category = getAssignmentCategory(resolvedType);
      const ownerSlug = buildEntityFolderName(ownerId, resolvedTitle || undefined);
      relativeKey = await saveCohortResourceFile({
        cohortSlug,
        category,
        ownerSlug,
        filename: file.name || "resource.pdf",
        bytes,
        contentType,
      });
    } else if (payload?.sub) {
      const cohortSlug = await resolveTeacherCohortSlug(payload.sub, subjectCode || undefined);
      const category = getAssignmentCategory(resolvedType);
      const ownerSlug = buildEntityFolderName(ownerId, resolvedTitle || undefined);
      relativeKey = await saveCohortResourceFile({
        cohortSlug,
        category,
        ownerSlug,
        filename: file.name || "resource.pdf",
        bytes,
        contentType,
      });
    } else {
      relativeKey = await saveResourceFile({
        scope,
        ownerId,
        filename: file.name || "resource.pdf",
        bytes,
        contentType,
      });
    }

    const id = `res_${crypto.randomUUID().slice(0, 12)}`;
    const url = `/api/resources/file?path=${encodeURIComponent(relativeKey)}`;

    return NextResponse.json({
      resource: {
        id,
        title: customTitle || file.name || "Attached PDF",
        kind: "pdf",
        url,
        file_path: relativeKey,
        file_name: file.name,
        size_bytes: bytes.length,
        created_at: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to upload resource.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
