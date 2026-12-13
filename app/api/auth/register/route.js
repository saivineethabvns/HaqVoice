import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, validateRegistration, hashPassword, makeSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST { role, name, phone, password, language?, site? } -> creates the account and logs in.
export async function POST(req) {
  const body = await req.json().catch(() => null);
  const { errors, value: v } = validateRegistration(body);
  if (errors.length) return NextResponse.json({ error: "invalid", fields: errors }, { status: 400 });

  const db = getDb();
  const taken = db.prepare("SELECT 1 FROM workers WHERE phone = ? UNION SELECT 1 FROM contractors WHERE phone = ?").get(v.phone, v.phone);
  if (taken) return NextResponse.json({ error: "taken" }, { status: 409 });

  const hash = v.password ? hashPassword(v.password) : null;
  const pinHash = v.pin ? hashPassword(v.pin) : null;
  let id;
  let user;
  if (v.role === "worker") {
    id = db.prepare("INSERT INTO workers (name, daily_rate, language, phone, password_hash, pin_hash) VALUES (?, 0, ?, ?, ?, ?)").run(v.name, v.language, v.phone, hash, pinHash).lastInsertRowid;
    user = { id, name: v.name, language: v.language };
  } else {
    const alias = v.name.toLowerCase();
    id = db.prepare("INSERT INTO contractors (name, site, aliases, phone, password_hash, pin_hash) VALUES (?, ?, ?, ?, ?, ?)").run(v.name, v.site, alias, v.phone, hash, pinHash).lastInsertRowid;
    user = { id, name: v.name, site: v.site };
  }
  const res = NextResponse.json({ role: v.role, user }, { status: 201 });
  res.cookies.set(SESSION_COOKIE, makeSession(v.role, Number(id)), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
