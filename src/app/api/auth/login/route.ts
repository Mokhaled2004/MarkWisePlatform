import { NextResponse } from "next/server";
import { verifyUserInNeon, createTokenBundle } from "@/lib/server/auth-db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { detail: "Email or phone number and password are required." },
        { status: 400 }
      );
    }

    const user = await verifyUserInNeon(email, password);
    const tokenBundle = createTokenBundle(user);

    return NextResponse.json(tokenBundle);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Invalid credentials.";
    return NextResponse.json({ detail: message }, { status: 401 });
  }
}
