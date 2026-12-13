// Passkey (WebAuthn) helpers. The browser and phone do the fingerprint / face / PIN check;
// we only store the public key. Challenges are single-use and expire after 5 minutes (replay protection).
import crypto from "node:crypto";

const TTL = 5 * 60_000;
const challenges = new Map();

export function relyingParty(req) {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  return { rpID: host.split(":")[0], origin: `${proto}://${host}` };
}

/** Remember a challenge; returns an id to put in a cookie. */
export function putChallenge(data, now = Date.now()) {
  for (const [k, v] of challenges) if (v.exp < now) challenges.delete(k);
  const id = crypto.randomBytes(16).toString("hex");
  challenges.set(id, { ...data, exp: now + TTL });
  return id;
}

/** Take (and delete) a challenge: it can be used once only. */
export function takeChallenge(id, now = Date.now()) {
  const c = challenges.get(id);
  challenges.delete(id);
  return c && c.exp >= now ? c : null;
}

export const CHALLENGE_COOKIE = "hv_challenge";
export const cookieOpts = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 };
