import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { notifications, parentStudentLinks, users } from "@/lib/db/schema";
import { verifyToken } from "@/lib/server/auth-db";

function getAuthUser(request: Request): { userId: string; role: string } | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const payload = verifyToken(authHeader.replace("Bearer ", "").trim());
  if (!payload?.sub) return null;
  return { userId: payload.sub, role: payload.role || "student" };
}

export async function GET(request: Request) {
  try {
    const auth = getAuthUser(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    if (auth.role === "parent") {
      const { searchParams } = new URL(request.url);
      const q = (searchParams.get("q") || "").trim();

      if (q.length >= 1) {
        const pattern = `%${q}%`;
        const matches = await withDbRetry(async () => {
          return await db
            .select({
              id: users.id,
              full_name: users.full_name,
              email: users.email,
              candidate_number: users.candidate_number,
              class_name: users.class_name,
            })
            .from(users)
            .where(
              and(
                eq(users.role, "student"),
                or(
                  ilike(users.full_name, pattern),
                  ilike(sql`COALESCE(${users.email}, '')`, pattern),
                  ilike(sql`COALESCE(${users.phone_number}, '')`, pattern),
                  ilike(sql`COALESCE(${users.candidate_number}, '')`, pattern)
                )
              )
            )
            .limit(8);
        });
        return NextResponse.json({ students: matches });
      }

      const rows = await withDbRetry(async () => {
        return await db
          .select({
            id: parentStudentLinks.id,
            parent_id: parentStudentLinks.parent_id,
            student_id: parentStudentLinks.student_id,
            relationship: parentStudentLinks.relationship,
            status: parentStudentLinks.status,
            linked_at: parentStudentLinks.linked_at,
            student_name: users.full_name,
            student_email: users.email,
            candidate_number: users.candidate_number,
            class_name: users.class_name,
          })
          .from(parentStudentLinks)
          .innerJoin(users, eq(parentStudentLinks.student_id, users.id))
          .where(eq(parentStudentLinks.parent_id, auth.userId))
          .orderBy(desc(parentStudentLinks.linked_at));
      });
      return NextResponse.json({ links: rows });
    }

    if (auth.role === "student") {
      const rows = await withDbRetry(async () => {
        return await db
          .select({
            id: parentStudentLinks.id,
            parent_id: parentStudentLinks.parent_id,
            student_id: parentStudentLinks.student_id,
            relationship: parentStudentLinks.relationship,
            status: parentStudentLinks.status,
            linked_at: parentStudentLinks.linked_at,
            parent_name: users.full_name,
            parent_phone: users.phone_number,
            parent_email: users.email,
          })
          .from(parentStudentLinks)
          .innerJoin(users, eq(parentStudentLinks.parent_id, users.id))
          .where(eq(parentStudentLinks.student_id, auth.userId))
          .orderBy(desc(parentStudentLinks.linked_at));
      });
      return NextResponse.json({ links: rows });
    }

    return NextResponse.json({ links: [] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load parent links.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = getAuthUser(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (auth.role !== "parent") {
      return NextResponse.json({ error: "Only parent accounts can send parenting requests." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const rawStudentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
    const rawIdentifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
    const relationship =
      typeof body.relationship === "string" && body.relationship.trim()
        ? body.relationship.trim().toLowerCase()
        : "parent";

    if (!rawStudentId && !rawIdentifier) {
      return NextResponse.json(
        { error: "Please select your child or enter their name, email, phone, or candidate #." },
        { status: 400 }
      );
    }

    const lowerId = rawIdentifier.toLowerCase();

    // Find student by explicit student_id (from autocomplete) or by email / phone / candidate_number / full_name
    const matchedStudents = await withDbRetry(async () => {
      return await db
        .select({
          id: users.id,
          full_name: users.full_name,
          email: users.email,
          candidate_number: users.candidate_number,
          class_name: users.class_name,
        })
        .from(users)
        .where(
          rawStudentId
            ? and(eq(users.role, "student"), eq(users.id, rawStudentId))
            : and(
                eq(users.role, "student"),
                or(
                  sql`LOWER(COALESCE(${users.email}, '')) = ${lowerId}`,
                  eq(users.phone_number, rawIdentifier),
                  sql`LOWER(COALESCE(${users.candidate_number}, '')) = ${lowerId}`,
                  sql`LOWER(${users.full_name}) = ${lowerId}`
                )
              )
        )
        .limit(1);
    });

    const student = matchedStudents[0];
    if (!student) {
      return NextResponse.json(
        { error: "No student account found with that email, phone number, or candidate #." },
        { status: 404 }
      );
    }

    const parentRows = await withDbRetry(async () => {
      return await db
        .select({ full_name: users.full_name })
        .from(users)
        .where(eq(users.id, auth.userId))
        .limit(1);
    });
    const parentName = parentRows[0]?.full_name || "A parent";

    // Check existing link
    const existing = await withDbRetry(async () => {
      return await db
        .select()
        .from(parentStudentLinks)
        .where(
          and(
            eq(parentStudentLinks.parent_id, auth.userId),
            eq(parentStudentLinks.student_id, student.id)
          )
        )
        .limit(1);
    });

    let linkRow;
    if (existing.length > 0) {
      const cur = existing[0];
      if (cur.status === "active") {
        return NextResponse.json(
          { error: `You are already linked with ${student.full_name}.` },
          { status: 409 }
        );
      }
      if (cur.status === "pending") {
        return NextResponse.json(
          { error: `A parenting request is already pending for ${student.full_name}.` },
          { status: 409 }
        );
      }

      // Re-open declined request
      const updated = await withDbRetry(async () => {
        return await db
          .update(parentStudentLinks)
          .set({ status: "pending", relationship, linked_at: new Date() })
          .where(eq(parentStudentLinks.id, cur.id))
          .returning();
      });
      linkRow = updated[0];
    } else {
      const inserted = await withDbRetry(async () => {
        return await db
          .insert(parentStudentLinks)
          .values({
            id: `plink_${crypto.randomUUID()}`,
            parent_id: auth.userId,
            student_id: student.id,
            relationship,
            status: "pending",
            linked_at: new Date(),
          })
          .returning();
      });
      linkRow = inserted[0];
    }

    // Notify student
    await withDbRetry(async () => {
      await db.insert(notifications).values({
        id: `notif_${crypto.randomUUID()}`,
        user_id: student.id,
        title: "New Parenting Request",
        message: `${parentName} sent a request to link as your ${relationship}. Accept or decline on your dashboard.`,
        type: "info",
        link: "/dashboard",
        is_read: false,
        created_at: new Date(),
      });
    }).catch((e) => console.warn("Failed to notify student of parent request:", e));

    return NextResponse.json({
      link: {
        ...linkRow,
        student_name: student.full_name,
        student_email: student.email,
        candidate_number: student.candidate_number,
        class_name: student.class_name,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send parenting request.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = getAuthUser(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (auth.role !== "student") {
      return NextResponse.json({ error: "Only students can respond to parenting requests." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const linkId = typeof body.link_id === "string" ? body.link_id.trim() : "";
    const action = body.action === "accept" ? "accept" : body.action === "decline" ? "decline" : null;

    if (!linkId || !action) {
      return NextResponse.json({ error: "link_id and action ('accept' | 'decline') are required." }, { status: 400 });
    }

    const existing = await withDbRetry(async () => {
      return await db
        .select()
        .from(parentStudentLinks)
        .where(
          and(
            eq(parentStudentLinks.id, linkId),
            eq(parentStudentLinks.student_id, auth.userId)
          )
        )
        .limit(1);
    });

    if (existing.length === 0) {
      return NextResponse.json({ error: "Parenting request not found." }, { status: 404 });
    }

    const newStatus = action === "accept" ? "active" : "declined";

    const updated = await withDbRetry(async () => {
      return await db
        .update(parentStudentLinks)
        .set({ status: newStatus, linked_at: new Date() })
        .where(eq(parentStudentLinks.id, linkId))
        .returning();
    });

    const studentRows = await withDbRetry(async () => {
      return await db
        .select({ full_name: users.full_name })
        .from(users)
        .where(eq(users.id, auth.userId))
        .limit(1);
    });
    const studentName = studentRows[0]?.full_name || "Your child";

    // Notify parent of student's decision
    await withDbRetry(async () => {
      await db.insert(notifications).values({
        id: `notif_${crypto.randomUUID()}`,
        user_id: existing[0].parent_id,
        title: action === "accept" ? "Parenting Request Accepted" : "Parenting Request Declined",
        message:
          action === "accept"
            ? `${studentName} accepted your parenting request! You can now view their progress on your dashboard.`
            : `${studentName} declined your parenting request.`,
        type: action === "accept" ? "success" : "warning",
        link: "/dashboard",
        is_read: false,
        created_at: new Date(),
      });
    }).catch((e) => console.warn("Failed to notify parent:", e));

    return NextResponse.json({ link: updated[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update parenting request.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
