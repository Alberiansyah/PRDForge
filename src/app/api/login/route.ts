import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const password = process.env.APP_PASSWORD ?? "";
  if (!password) return NextResponse.json({ ok: true });
  if (String(body.password ?? "") !== password) {
    return NextResponse.json({ ok: false, error: "Password salah" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("forge_session", Buffer.from(`forge:${password}:v1`).toString("base64url"), {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}
