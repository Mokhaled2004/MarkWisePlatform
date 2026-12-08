import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createTokenBundle, toPublicUser } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const stateParam = searchParams.get("state");
  const errParam = searchParams.get("error");

  if (errParam || !code) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(errParam || "Google sign-in was cancelled.")}`
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() || `${origin}/api/auth/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Google OAuth credentials are missing.")}`
    );
  }

  let requestedRole = "teacher";
  if (stateParam) {
    try {
      const parsed = JSON.parse(Buffer.from(stateParam, "base64url").toString("utf8"));
      if (parsed.role === "student" || parsed.role === "parent" || parsed.role === "teacher") {
        requestedRole = parsed.role;
      }
    } catch {
      // ignore invalid state
    }
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new Error("Failed to exchange Google authorization code.");
    }
    const tokenData = await tokenRes.json();

    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      throw new Error("Failed to fetch Google user profile.");
    }
    const profile = await userRes.json();
    const email = String(profile.email || "").trim().toLowerCase();
    const fullName = String(profile.name || email.split("@")[0] || "User").trim();
    if (!email) {
      throw new Error("Google account did not return an email address.");
    }

    const existing = await withDbRetry(() =>
      db.select().from(users).where(eq(users.email, email)).limit(1)
    );

    let user = existing[0];
    if (!user) {
      const newId = `usr_${crypto.randomUUID().slice(0, 12)}`;
      const teacherCode =
        requestedRole === "teacher"
          ? `TEA-${Math.floor(1000 + Math.random() * 9000)}`
          : null;
      const candidateNumber =
        requestedRole === "student"
          ? `ST-${crypto.randomUUID().slice(0, 5).toUpperCase()}`
          : null;

      const inserted = await withDbRetry(() =>
        db
          .insert(users)
          .values({
            id: newId,
            email,
            full_name: fullName,
            hashed_password: "oauth_google",
            role: requestedRole,
            teacher_code: teacherCode,
            candidate_number: candidateNumber,
            credits: 250,
          })
          .returning()
      );
      user = inserted[0];
    }

    const bundle = createTokenBundle(user);
    const dest = new URL(`${origin}/login`);
    dest.searchParams.set("oauth_token", bundle.access_token);
    dest.searchParams.set("oauth_user", JSON.stringify(toPublicUser(user)));
    return NextResponse.redirect(dest.toString());
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Google sign-in failed.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(msg)}`);
  }
}
