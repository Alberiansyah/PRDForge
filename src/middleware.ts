import { NextRequest, NextResponse } from "next/server";

const COOKIE = "forge_session";
const VALID = process.env.APP_PASSWORD ?? "";

function makeToken() {
  // token deterministik sederhana dari password + salt statis — cukup untuk single-user tool
  return Buffer.from(`forge:${VALID}:v1`).toString("base64url");
}

export function sessionCookieValue() {
  return makeToken();
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/api/login")) {
    return NextResponse.next();
  }
  if (!VALID) return NextResponse.next(); // tanpa APP_PASSWORD → terbuka (dev)
  const token = req.cookies.get(COOKIE)?.value;
  if (token === makeToken()) return NextResponse.next();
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
