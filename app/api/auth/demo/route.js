import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, makeSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// One-click DEMO login for sharing the live site: /api/auth/demo?as=worker&key=<DEMO_LINK_KEY>
// Off unless DEMO_LINK_KEY is set. It can only ever sign in the two seeded demo accounts (Ramesh, Raju), never any other account.
const DEMO = {
  worker: { table: "workers", phone: "9876543210", home: "/" },
  contractor: { table: "contractors", phone: "9988776655", home: "/contractor" },
};

const same = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

export async function GET(req) {
  const secret = process.env.DEMO_LINK_KEY;
  const url = new URL(req.url);
  if (!secret || !same(url.searchParams.get("key") ?? "", secret)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const demo = DEMO[url.searchParams.get("as") ?? "worker"];
  if (!demo) return NextResponse.json({ error: "not found" }, { status: 404 });
  const user = getDb().prepare(`SELECT id FROM ${demo.table} WHERE phone = ?`).get(demo.phone);
  if (!user) return NextResponse.json({ error: "demo account missing" }, { status: 404 });

  // Behind Render's proxy the request URL is internal, so rebuild the public address from the forwarded headers.
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const res = NextResponse.redirect(`${proto}://${host}${demo.home}`);
  const role = url.searchParams.get("as") === "contractor" ? "contractor" : "worker";
  res.cookies.set(SESSION_COOKIE, makeSession(role, user.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
