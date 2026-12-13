// Wispr Flow speech-to-text (https://api-docs.wisprflow.ai). Server side only: the API key never reaches the browser.
// The browser records a 16 kHz WAV and posts it to /api/wispr/transcribe; this module forwards it to Wispr Flow.
// Any failure returns { ok: false } and the app falls back to the browser's own speech recognition.

export const WISPR_URL = "https://platform-api.wisprflow.ai/api/v1/dash/api";
export const MAX_AUDIO_B64 = 2_800_000; // ~2 MB of WAV, about 60 s of 16 kHz mono; Wispr's own limit is 25 MB / 6 min
const LANGS = new Set(["hi", "te", "en"]);

export const wisprEnabled = (env = process.env) => !!env.WISPR_API_KEY;

export function buildRequest({ audio, lang, dictionary = [] }) {
  const language = LANGS.has(lang) ? [lang] : ["en"];
  return {
    audio,
    language,
    context: { app: { name: "HaqVoice", type: "other" }, dictionary_context: ["HaqVoice", ...dictionary].slice(0, 30) },
    properties: { language: language[0], app_type: "other" }, // deprecated; ignored when `context` is present, harmless otherwise
  };
}

/** @returns {{ok:true,text:string,language?:string}|{ok:false,reason:string}} */
export async function transcribe({ audio, lang, dictionary }, { fetchImpl = globalThis.fetch, env = process.env, timeoutMs = 15000 } = {}) {
  if (!wisprEnabled(env)) return { ok: false, reason: "disabled" };
  if (typeof audio !== "string" || audio.length < 100) return { ok: false, reason: "no audio" };
  if (audio.length > MAX_AUDIO_B64) return { ok: false, reason: "too long" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(WISPR_URL, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.WISPR_API_KEY}` },
      body: JSON.stringify(buildRequest({ audio, lang, dictionary })),
    });
    if (!res.ok) return { ok: false, reason: `wispr ${res.status}` };
    const data = await res.json();
    if (typeof data?.text !== "string") return { ok: false, reason: "bad response" };
    return { ok: true, text: data.text.trim(), language: data.detected_language };
  } catch {
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}

// Light per-IP limit so an open endpoint (voice login happens before sign-in) cannot burn the API credits.
const hits = new Map();
export function allow(key, now = Date.now(), limit = 30, windowMs = 60_000) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
