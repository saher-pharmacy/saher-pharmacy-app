import { NextRequest, NextResponse } from "next/server";
import { userFromToken, handleAction, ApiError } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "") || "";
    const ctx = await userFromToken(token);
    if (!ctx) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
    const { type, payload } = await req.json();
    return NextResponse.json(await handleAction(ctx.user, ctx.pharmacy, type, payload));
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "حصل خطأ" }, { status: e instanceof ApiError ? 400 : 500 });
  }
}
