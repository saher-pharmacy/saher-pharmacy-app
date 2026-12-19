import { NextRequest, NextResponse } from "next/server";
import { userFromToken, stateFor } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") || "";
  const ctx = await userFromToken(token);
  if (!ctx) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
  return NextResponse.json(await stateFor(ctx.user, ctx.pharmacy), { headers: { "Cache-Control": "no-store, max-age=0" } });
}
