import { NextRequest, NextResponse } from "next/server";
import { makeSessionToken } from "@/lib/session";

const COOKIE = "forge_session";
const VALID = process.env.APP_PASSWORD ?? "";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/api/login")) {
    return NextResponse.next();
  }
  if (!VALID) return NextResponse.next(); // tanpa APP_PASSWORD → terbuka (dev)
  const token = req.cookies.get(COOKIE)?.value;
  const expected = await makeSessionToken(VALID);
  if (token === expected) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
