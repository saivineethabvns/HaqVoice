"use client";

// Browser side of passkey (fingerprint / face / phone-lock) sign-in. Nothing biometric leaves the device.
import { startRegistration, startAuthentication, browserSupportsWebAuthn, platformAuthenticatorIsAvailable } from "@simplewebauthn/browser";

export async function passkeysSupported() {
  try { return browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable()); } catch { return false; }
}

const cancelled = (e) => e?.name === "NotAllowedError" || e?.name === "AbortError";

export async function passkeyLogin() {
  try {
    const opts = await (await fetch("/api/auth/passkey/login")).json();
    const resp = await startAuthentication({ optionsJSON: opts });
    const res = await fetch("/api/auth/passkey/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(resp) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, ...data } : { ok: false };
  } catch (e) {
    return { ok: false, cancelled: cancelled(e) };
  }
}

export async function passkeyRegister() {
  try {
    const r = await fetch("/api/auth/passkey/register");
    if (!r.ok) return { ok: false };
    const resp = await startRegistration({ optionsJSON: await r.json() });
    const res = await fetch("/api/auth/passkey/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(resp) });
    if (res.ok) {
      const me = await (await fetch("/api/auth/me")).json();
      if (me.user) localStorage.setItem(`hv_passkey_${me.role}${me.user.id}`, "1");
    }
    return { ok: res.ok };
  } catch (e) {
    return { ok: false, cancelled: cancelled(e) };
  }
}
