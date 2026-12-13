import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, makeSession } from "@/lib/auth";
import { relyingParty, putChallenge, takeChallenge, CHALLENGE_COOKIE, cookieOpts } from "@/lib/passkey";

export const dynamic = "force-dynamic";

// GET: start a passkey sign-in. No phone number or password: the device offers the saved passkey.
export async function GET(req) {
  const { rpID } = relyingParty(req);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  const res = NextResponse.json(options);
  res.cookies.set(CHALLENGE_COOKIE, putChallenge({ kind: "login", challenge: options.challenge }), cookieOpts);
  return res;
}

// POST: verify the signed challenge and start a session.
export async function POST(req) {
  const jar = await cookies();
  const c = takeChallenge(jar.get(CHALLENGE_COOKIE)?.value);
  if (!c || c.kind !== "login") return NextResponse.json({ error: "challenge" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const db = getDb();
  const row = body?.id ? db.prepare("SELECT * FROM passkeys WHERE credential_id = ?").get(String(body.id)) : null;
  if (!row) return NextResponse.json({ error: "wrong" }, { status: 401 });
  const { rpID, origin } = relyingParty(req);
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: c.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: row.credential_id, publicKey: Buffer.from(row.public_key, "base64url"), counter: row.counter, transports: row.transports ? row.transports.split(",") : undefined },
    });
  } catch {
    return NextResponse.json({ error: "wrong" }, { status: 401 });
  }
  if (!v.verified) return NextResponse.json({ error: "wrong" }, { status: 401 });
  db.prepare("UPDATE passkeys SET counter = ? WHERE id = ?").run(v.authenticationInfo.newCounter, row.id);
  const table = row.role === "worker" ? "workers" : "contractors";
  const user = db.prepare(`SELECT id, name${row.role === "worker" ? ", language" : ", site"} FROM ${table} WHERE id = ?`).get(row.user_id);
  if (!user) return NextResponse.json({ error: "wrong" }, { status: 401 });
  const res = NextResponse.json({ role: row.role, user });
  res.cookies.set(SESSION_COOKIE, makeSession(row.role, user.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
