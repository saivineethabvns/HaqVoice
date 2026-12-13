import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { getDb } from "@/lib/db";
import { sessionUser } from "@/lib/session";
import { relyingParty, putChallenge, takeChallenge, CHALLENGE_COOKIE, cookieOpts } from "@/lib/passkey";

export const dynamic = "force-dynamic";

const nameOf = (db, s) =>
  (s.role === "worker" ? db.prepare("SELECT name, phone FROM workers WHERE id = ?") : db.prepare("SELECT name, phone FROM contractors WHERE id = ?")).get(s.id);

// GET: start adding a passkey to the logged-in account.
export async function GET(req) {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "auth" }, { status: 401 });
  const db = getDb();
  const u = nameOf(db, s);
  if (!u) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { rpID } = relyingParty(req);
  const existing = db.prepare("SELECT credential_id, transports FROM passkeys WHERE role = ? AND user_id = ?").all(s.role, s.id);
  const options = await generateRegistrationOptions({
    rpName: "HaqVoice",
    rpID,
    userName: u.phone || u.name,
    userDisplayName: u.name,
    userID: new TextEncoder().encode(`${s.role}:${s.id}`),
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.credential_id, transports: c.transports ? c.transports.split(",") : undefined })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  const res = NextResponse.json(options);
  res.cookies.set(CHALLENGE_COOKIE, putChallenge({ kind: "register", challenge: options.challenge, role: s.role, id: s.id }), cookieOpts);
  return res;
}

// POST: finish it with the browser's response.
export async function POST(req) {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "auth" }, { status: 401 });
  const jar = await cookies();
  const c = takeChallenge(jar.get(CHALLENGE_COOKIE)?.value);
  if (!c || c.kind !== "register" || c.role !== s.role || c.id !== s.id) return NextResponse.json({ error: "challenge" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const { rpID, origin } = relyingParty(req);
  let v;
  try {
    v = await verifyRegistrationResponse({ response: body, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
  } catch {
    return NextResponse.json({ error: "verify" }, { status: 400 });
  }
  if (!v.verified) return NextResponse.json({ error: "verify" }, { status: 400 });
  const { credential } = v.registrationInfo;
  getDb()
    .prepare("INSERT OR IGNORE INTO passkeys (role, user_id, credential_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?, ?)")
    .run(s.role, s.id, credential.id, Buffer.from(credential.publicKey).toString("base64url"), credential.counter, (credential.transports ?? []).join(","));
  return NextResponse.json({ ok: true });
}
