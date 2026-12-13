import { NextResponse } from "next/server";

// Server-side redirect: a visitor with no session cookie who opens any page goes straight to /login, before any
// page code runs. (The cookie is only checked for presence here; the signature is verified by the API routes.)
const PUBLIC = ["/login", "/signup", "/confirm"];

export function middleware(req) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (req.cookies.get("hv_session")) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Pages only: skip the API, Next internals and static files (anything with a file extension).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
