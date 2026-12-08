import { NextResponse } from "next/server";
import { verifyToken, findUserByIdInNeon, toPublicUser } from "@/lib/server/auth-db";

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const payload = verifyToken(token);

    if (!payload) {
      return NextResponse.json({ detail: "Invalid or expired token" }, { status: 401 });
    }

    const user = await findUserByIdInNeon(payload.sub);
    if (!user) {
      return NextResponse.json({ detail: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user: toPublicUser(user) });
  } catch {
    return NextResponse.json({ detail: "Internal Server Error" }, { status: 500 });
  }
}
