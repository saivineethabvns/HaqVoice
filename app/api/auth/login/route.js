import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, verifyPin, makeSession, checkLock, recordFail, clearFails } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST { workerId, pin } -> sets a signed httpOnly session cookie.
export async function POST(req) {
  const body = await req.json().catch(() => null);
  const workerId = Number(body?.workerId);
  const w = getDb().prepare("SELECT id, name, language, pin_hash FROM workers WHERE id = ?").get(workerId);
  if (!w) return NextResponse.json({ error: "unknown" }, { status: 400 });
  const wait = checkLock(w.id);
  if (wait) return NextResponse.json({ error: "locked", wait }, { status: 429 });
  if (!verifyPin(body?.pin, w.pin_hash)) {
    recordFail(w.id);
    return NextResponse.json({ error: "wrong" }, { status: 401 });
  }
  clearFails(w.id);
  const res = NextResponse.json({ worker: { id: w.id, name: w.name, language: w.language } });
  res.cookies.set(SESSION_COOKIE, makeSession(w.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
