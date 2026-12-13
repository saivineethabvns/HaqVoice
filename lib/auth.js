// Accounts: mobile number + password (scrypt-hashed). A signed, httpOnly cookie holds the session.
import crypto from "node:crypto";

export const SESSION_COOKIE = "hv_session";
const SESSION_MS = 1000 * 60 * 60 * 12; // 12 hours

export function hashPassword(pw, salt = crypto.randomBytes(8).toString("hex")) {
  const h = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return `${salt}:${h}`;
}

export function verifyPassword(pw, stored) {
  if (!stored || typeof pw !== "string" || pw.length === 0 || pw.length > 200) return false;
  const [salt, h] = stored.split(":");
  const test = crypto.scryptSync(pw, salt, 32);
  const want = Buffer.from(h, "hex");
  return want.length === test.length && crypto.timingSafeEqual(want, test);
}

/** Indian mobile number -> 10 digits, or null. Accepts +91 / 0 prefixes, spaces and dashes. */
export function normalizePhone(input) {
  let d = String(input ?? "").replace(/[^\d]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** A PIN is exactly 4 digits: easy to say aloud, for people who cannot type a password. */
export const isPin = (v) => /^\d{4}$/.test(String(v ?? ""));

/** True when `secret` is the account's password, or (if it is 4 digits) the account's PIN. */
export function verifyCredential(secret, user) {
  if (!user) return false;
  if (isPin(secret)) return verifyPassword(String(secret), user.pin_hash);
  return verifyPassword(secret, user.password_hash);
}

export function validateRegistration(b) {
  const errors = [];
  const name = String(b?.name ?? "").trim();
  if (name.length < 2 || name.length > 60) errors.push("name");
  const phone = normalizePhone(b?.phone);
  if (!phone) errors.push("phone");
  const password = String(b?.password ?? "");
  const pin = String(b?.pin ?? "");
  if (pin && !isPin(pin)) errors.push("pin");
  // A password is needed only when no PIN was chosen (workers who cannot type sign up with a PIN alone).
  if (!isPin(pin) && (password.length < 8 || password.length > 72)) errors.push("password");
  if (password && (password.length < 8 || password.length > 72) && !errors.includes("password")) errors.push("password");
  if (!["worker", "contractor"].includes(b?.role)) errors.push("role");
  const language = ["hi", "te", "en"].includes(b?.language) ? b.language : "hi";
  return { errors, value: { name, phone, password, pin: isPin(pin) ? pin : "", role: b?.role, language, site: String(b?.site ?? "").trim().slice(0, 80) } };
}

function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  globalThis.__haqvoiceSecret ??= crypto.randomBytes(32).toString("hex"); // sessions reset on restart
  return globalThis.__haqvoiceSecret;
}

const sign = (payload) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

export function makeSession(role, id, now = Date.now()) {
  const payload = `${role}.${id}.${now + SESSION_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** { role, id } from a cookie value, or null when missing, forged or expired. */
export function readSession(value, now = Date.now()) {
  if (!value) return null;
  const [role, id, exp, sig] = String(value).split(".");
  if (!["worker", "contractor"].includes(role) || !id || !exp || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`${role}.${id}.${exp}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(exp) < now) return null;
  return { role, id: Number(id) };
}

// Slow down password guessing: 5 wrong tries lock that account for a minute.
const fails = new Map();
export function checkLock(key, now = Date.now()) {
  const f = fails.get(key);
  return f && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
}
export function recordFail(key, now = Date.now()) {
  const f = fails.get(key) ?? { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= 5) { f.until = now + 60_000; f.n = 0; }
  fails.set(key, f);
}
export function clearFails(key) { fails.delete(key); }
