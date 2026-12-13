import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, verifyCredential, normalizePhone, makeSession, checkLock, recordFail, clearFails } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST { phone, password } (password may also be the account's 4-digit PIN) -> sets a signed httpOnly session cookie. Works for workers and contractors.
export async function POST(req) {
  const body = await req.json().catch(() => null);
  const phone = normalizePhone(body?.phone);
  if (!phone) return NextResponse.json({ error: "phone" }, { status: 400 });
  const wait = checkLock(phone);
  if (wait) return NextResponse.json({ error: "locked", wait }, { status: 429 });

  const db = getDb();
  let role = "worker";
  let user = db.prepare("SELECT id, name, language, password_hash, pin_hash FROM workers WHERE phone = ?").get(phone);
  if (!user) {
    role = "contractor";
    user = db.prepare("SELECT id, name, site, password_hash, pin_hash FROM contractors WHERE phone = ?").get(phone);
  }
  // Same answer for "no such number" and "wrong password", so numbers cannot be probed.
  if (!user || !verifyCredential(body?.password, user)) {
    recordFail(phone);
    return NextResponse.json({ error: "wrong" }, { status: 401 });
  }
  clearFails(phone);
  const { password_hash: _h, pin_hash: _p, ...safe } = user;
  const res = NextResponse.json({ role, user: safe });
  res.cookies.set(SESSION_COOKIE, makeSession(role, user.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
