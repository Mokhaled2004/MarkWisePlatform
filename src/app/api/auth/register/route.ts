import { NextResponse } from "next/server";
import { createUserInNeon, createTokenBundle } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { full_name, email, password, role, phone_number, class_name } = body;

    const assignedRole: "teacher" | "student" | "parent" =
      role === "student" ? "student" : role === "parent" ? "parent" : "teacher";

    if (!full_name || !password) {
      return NextResponse.json(
        { detail: "Full name and password are required." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { detail: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    if (assignedRole === "parent") {
      if (!phone_number || !String(phone_number).trim()) {
        return NextResponse.json(
          { detail: "Phone number is required for parent registration." },
          { status: 400 }
        );
      }
    } else {
      if (!email || !String(email).trim()) {
        return NextResponse.json(
          { detail: "Email address is required." },
          { status: 400 }
        );
      }
      if (assignedRole === "teacher" && !phone_number) {
        return NextResponse.json(
          { detail: "Phone number is required for teacher verification." },
          { status: 400 }
        );
      }
    }

    const newUser = await createUserInNeon({
      full_name,
      email,
      password,
      role: assignedRole,
      phone_number,
      class_name,
    });

    const tokenBundle = createTokenBundle(newUser);
    return NextResponse.json(tokenBundle);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Registration failed.";
    return NextResponse.json({ detail: message }, { status: 400 });
  }
}
