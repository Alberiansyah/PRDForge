import { NextRequest, NextResponse } from "next/server";
import { makeSessionToken } from "@/lib/session";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const password = process.env.APP_PASSWORD ?? "";
  if (!password) return NextResponse.json({ ok: true });
  if (String(body.password ?? "") !== password) {
    return NextResponse.json({ ok: false, error: "Password salah" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  const token = await makeSessionToken(password);
  res.cookies.set("forge_session", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}
