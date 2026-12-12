// Worker login: a 4-digit PIN (hashed with scrypt) and a signed, httpOnly session cookie.
// Designed for people who cannot read: they pick their own tile and tap a PIN on a big keypad.
import crypto from "node:crypto";

export const SESSION_COOKIE = "hv_session";
const SESSION_MS = 1000 * 60 * 60 * 12; // 12 hours

export function hashPin(pin, salt = crypto.randomBytes(8).toString("hex")) {
  const h = crypto.scryptSync(String(pin), salt, 32).toString("hex");
  return `${salt}:${h}`;
}

export function verifyPin(pin, stored) {
  if (!stored || !/^\d{4}$/.test(String(pin))) return false;
  const [salt, h] = stored.split(":");
  const test = crypto.scryptSync(String(pin), salt, 32);
  const want = Buffer.from(h, "hex");
  return want.length === test.length && crypto.timingSafeEqual(want, test);
}

function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  globalThis.__haqvoiceSecret ??= crypto.randomBytes(32).toString("hex"); // sessions reset on restart
  return globalThis.__haqvoiceSecret;
}

const sign = (payload) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

export function makeSession(workerId, now = Date.now()) {
  const payload = `${workerId}.${now + SESSION_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** Returns the worker id from a cookie value, or null when missing, forged or expired. */
export function readSession(value, now = Date.now()) {
  if (!value) return null;
  const [id, exp, sig] = String(value).split(".");
  if (!id || !exp || !sig) return null;
  const good = sign(`${id}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(exp) < now) return null;
  return Number(id);
}

// Slow down PIN guessing: 5 wrong tries lock that worker for a minute.
const fails = new Map();
export function checkLock(workerId, now = Date.now()) {
  const f = fails.get(workerId);
  return f && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
}
export function recordFail(workerId, now = Date.now()) {
  const f = fails.get(workerId) ?? { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= 5) { f.until = now + 60_000; f.n = 0; }
  fails.set(workerId, f);
}
export function clearFails(workerId) { fails.delete(workerId); }
