import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, or } from "drizzle-orm";
import { db, withDbRetry } from "@/lib/db";
import { users, UserSelect } from "@/lib/db/schema";

export interface PublicUser {
  id: string;
  email: string | null;
  full_name: string;
  role: "teacher" | "student" | "parent" | "admin";
  class_name?: string | null;
  teacher_code?: string | null;
  avatar_url?: string | null;
  phone_number?: string | null;
  candidate_number?: string | null;
  school_id?: string | null;
  credits: number;
}

export interface TokenBundle {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: PublicUser;
}

const JWT_SECRET = process.env.JWT_SECRET || "markwise-edexcel-super-secret-production-jwt-key-2025";

export function toPublicUser(user: UserSelect): PublicUser {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: (user.role as "teacher" | "student" | "parent" | "admin") || "teacher",
    class_name: user.class_name,
    teacher_code: user.teacher_code,
    avatar_url: user.avatar_url,
    phone_number: user.phone_number,
    candidate_number: user.candidate_number,
    school_id: user.school_id,
    credits: user.credits ?? 250,
  };
}

/**
 * Creates a new user in Neon PostgreSQL via Drizzle ORM.
 * Wrapped in withDbRetry to handle Neon compute wakeups seamlessly.
 */
export async function createUserInNeon(data: {
  full_name: string;
  email?: string | null;
  password: string;
  role: "teacher" | "student" | "parent";
  phone_number?: string;
  class_name?: string;
  candidate_number?: string;
  school_id?: string;
}): Promise<UserSelect> {
  const cleanEmail = data.email?.trim() ? data.email.trim().toLowerCase() : null;
  const cleanPhone = data.phone_number?.trim() ? data.phone_number.trim() : null;

  // 1. Check for existing user by email or phone
  if (cleanEmail) {
    const existing = await withDbRetry(async () => {
      return await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    });

    if (existing.length > 0) {
      throw new Error("An account with this email address already exists. Please sign in.");
    }
  }

  if (cleanPhone && data.role === "parent") {
    const existingPhone = await withDbRetry(async () => {
      return await db.select().from(users).where(eq(users.phone_number, cleanPhone)).limit(1);
    });

    if (existingPhone.length > 0) {
      throw new Error("A parent account with this phone number already exists. Please sign in.");
    }
  }

  // 2. Hash password with bcrypt (rounds=12 to match Python backend)
  const hashedPassword = await bcrypt.hash(data.password, 12);

  const isTeacher = data.role === "teacher";
  const teacherCode = isTeacher ? `TEA-${Math.floor(1000 + Math.random() * 9000)}` : null;
  const newId = `usr_${crypto.randomUUID()}`;

  // 3. Insert into Neon DB
  const inserted = await withDbRetry(async () => {
    return await db
      .insert(users)
      .values({
        id: newId,
        email: cleanEmail,
        full_name: data.full_name.trim(),
        hashed_password: hashedPassword,
        auth_provider: "email",
        role: data.role,
        teacher_code: teacherCode,
        class_name: data.class_name?.trim() || null,
        phone_number: data.phone_number?.trim() || null,
        candidate_number: data.candidate_number?.trim() || null,
        credits: 250,
        last_credit_reset: new Date(),
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning();
  });

  return inserted[0];
}

/**
 * Verifies credentials against Neon PostgreSQL via Drizzle ORM.
 * Wrapped in withDbRetry to handle Neon compute wakeups seamlessly.
 */
export async function verifyUserInNeon(identifier: string, password: string): Promise<UserSelect> {
  const raw = identifier.trim();
  const cleanEmail = raw.toLowerCase();

  const foundUsers = await withDbRetry(async () => {
    return await db
      .select()
      .from(users)
      .where(or(eq(users.email, cleanEmail), eq(users.phone_number, raw)))
      .limit(1);
  });

  if (foundUsers.length === 0) {
    throw new Error("Invalid credentials. Please check your email/phone and password.");
  }

  const user = foundUsers[0];

  if (!user.hashed_password) {
    throw new Error("Account was created using an external provider. Please sign in accordingly.");
  }

  const isMatch = await bcrypt.compare(password, user.hashed_password);
  if (!isMatch) {
    throw new Error("Invalid email or password. Please try again.");
  }

  return user;
}

/**
 * Finds user by ID in Neon PostgreSQL.
 */
export async function findUserByIdInNeon(id: string): Promise<UserSelect | null> {
  const results = await withDbRetry(async () => {
    return await db.select().from(users).where(eq(users.id, id)).limit(1);
  });
  return results[0] || null;
}

/**
 * Generates an encrypted JWT token bundle.
 */
export function createTokenBundle(user: UserSelect): TokenBundle {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.full_name,
    exp: Math.floor(Date.now() / 1000) + 3600 * 24 * 7, // 7 days
    iat: Math.floor(Date.now() / 1000),
    type: "access",
  };

  const header = { alg: "HS256", typ: "JWT" };
  const encodeB64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");

  const headerB64 = encodeB64(header);
  const payloadB64 = encodeB64(payload);
  const signature = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");

  const token = `${headerB64}.${payloadB64}.${signature}`;
  const refreshToken = `ref_${crypto.randomBytes(24).toString("hex")}`;

  return {
    access_token: token,
    refresh_token: refreshToken,
    token_type: "Bearer",
    expires_in: 3600 * 24 * 7,
    user: toPublicUser(user),
  };
}

export function verifyToken(token: string): { sub: string; email: string; role: string } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signature] = parts;
    const expectedSig = crypto
      .createHmac("sha256", JWT_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest("base64url");

    if (signature !== expectedSig) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() / 1000 > payload.exp) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
