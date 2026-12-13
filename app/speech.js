// Browser text-to-speech helpers (Web Speech API).

// True when we know the browser has NO voice for this language (an empty list means "not loaded yet").
export function missingVoice(lang) {
  if (typeof window === "undefined" || !window.speechSynthesis) return true;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return false;
  const prefix = lang.split("-")[0].toLowerCase();
  return !voices.some((v) => v.lang.toLowerCase().startsWith(prefix));
}

// Telugu and Hindi use a natural server voice (Sarvam Bulbul) when it is configured; any failure falls back to the browser voice.
let serverTts = true;
let audioEl = null;
let endAudio = null; // resolves the speak() that is playing, so stopSpeaking() never leaves a caller waiting

// Long answers are cut into sentences: they are all fetched at once and played in order,
// so speech starts after the first short sentence instead of after the whole answer is synthesised.
function sentences(text) {
  const parts = text.match(/[^.!?।\n]+[.!?।]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
  const out = [];
  for (const p of parts) {
    if (out.length && out[out.length - 1].length < 25) out[out.length - 1] += " " + p; // keep tiny fragments together
    else out.push(p);
  }
  return out.slice(0, 6);
}

function playBlob(blob, text) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    endAudio?.();
    audioEl?.pause();
    const a = new Audio(url);
    audioEl = a;
    const finish = (ok) => { clearTimeout(safety); URL.revokeObjectURL(url); if (endAudio === stop) endAudio = null; resolve(ok); };
    const stop = () => finish("stopped");
    endAudio = stop;
    const safety = setTimeout(() => finish(true), 4000 + text.length * 200);
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.play().catch(() => finish(false));
  });
}

let speakGen = 0; // a newer speak() or stopSpeaking() cancels the chunks still waiting
async function speakServer(text, lang) {
  const gen = ++speakGen;
  const l = lang.split("-")[0];
  if (!serverTts || (l !== "te" && l !== "hi")) return false;
  const chunks = sentences(text);
  const blobs = chunks.map((c) => fetchTts(c, l)); // all requests start now, in parallel
  blobs.forEach((p) => p.catch(() => {}));
  for (let i = 0; i < chunks.length; i++) {
    let blob;
    try { blob = await blobs[i]; } catch { return i > 0; }
    if (gen !== speakGen) return true;
    const r = await playBlob(blob, chunks[i]);
    if (r === "stopped") return true; // stopSpeaking(): do not play the rest
    if (!r) return i > 0;
  }
  return true;
}

// Spoken prompts are fetched once and kept, so repeated or pre-loaded prompts play instantly.
const ttsCache = new Map();
function fetchTts(text, l) {
  const key = `${l}|${text}`;
  if (!ttsCache.has(key)) {
    ttsCache.set(key, fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang: l }) })
      .then((r) => { if (!r.ok) { if (r.status === 503) serverTts = false; throw new Error("tts"); } return r.blob(); })
      .catch((e) => { ttsCache.delete(key); throw e; }));
  }
  return ttsCache.get(key);
}
/** Download these prompts in the background so they start without a wait. */
export function prefetchSpeech(texts, lang) {
  const l = lang.split("-")[0];
  if (typeof window === "undefined" || !serverTts || (l !== "te" && l !== "hi")) return;
  texts.forEach((t) => fetchTts(t, l).catch(() => {}));
}

export async function speak(text, lang) {
  if (typeof window === "undefined") return;
  window.speechSynthesis?.cancel();
  if (await speakServer(text, lang)) return;
  await speakBrowser(text, lang);
}

function speakBrowser(text, lang) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis || missingVoice(lang)) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.9;
    // Chrome sometimes never fires onend, so never wait longer than the text could take.
    const safety = setTimeout(resolve, 2500 + text.length * 120);
    const done = () => { clearTimeout(safety); resolve(); };
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (typeof window === "undefined") return;
  speakGen++;
  audioEl?.pause();
  endAudio?.();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// ---------- speech recognition ----------

function getRecognition() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Listen once. Resolves { text, confidence, alternatives }. `onInterim` receives the live transcript.
 * confidence is 0 when the browser did not report one (never treat 0 as "unsure").
 */
function listenBrowser(lang, onInterim, stopWhen) {
  return new Promise((resolve, reject) => {
    const SR = getRecognition();
    if (!SR) return reject(new Error("unsupported"));
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true; // short words like "haan" often arrive only as interim results
    rec.maxAlternatives = 3; // lets us notice "800" vs "1800"
    let text = "";
    let confidence = 0;
    let alternatives = [];
    rec.onresult = (e) => {
      text = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      onInterim?.(text);
      // Enough has been heard (a full number, a yes/no): answer now instead of waiting for the pause.
      if (stopWhen?.(text)) { resolve({ text, confidence: 0, alternatives: [text] }); try { rec.abort(); } catch {} return; }
      const last = e.results[e.results.length - 1];
      if (last.isFinal && e.results.length === 1) {
        confidence = last[0].confidence || 0;
        alternatives = Array.from(last).map((a) => a.transcript);
      }
    };
    rec.onerror = (e) => (e.error === "no-speech" || e.error === "aborted" ? resolve({ text, confidence, alternatives }) : reject(new Error(e.error || "speech-error")));
    rec.onend = () => resolve({ text, confidence, alternatives });
    try { rec.start(); } catch (err) { reject(err); }
  });
}

// ---------- Wispr Flow (via our server) with the browser recogniser as the fallback ----------

import { downsample, encodeWav, toBase64 } from "../lib/wav.js";

let wispr = { loaded: false, enabled: false, failures: 0 };

/** Ask the server once whether Wispr Flow is configured. */
export async function loadVoiceConfig() {
  if (wispr.loaded) return;
  try {
    const d = await fetch("/api/wispr/status").then((r) => r.json());
    wispr.enabled = !!d.enabled;
  } catch { /* stay on the browser recogniser */ }
  wispr.loaded = true;
}

export const wisprActive = () => wispr.enabled && wispr.failures < 2 && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
/** True when some speech engine is available (Wispr Flow or the browser's own). */
export const voiceSupported = () => wisprActive() || !!getRecognition();
export const voiceEngine = () => (getRecognition() ? "browser" : wisprActive() ? "wispr" : "none");

/** Record one utterance: stops after a pause, or after maxMs. Resolves base64 16 kHz WAV, or "" when nothing was said. */
async function recordUtterance({ maxMs = 12000, silenceMs = 1300, noSpeechMs = 6000, onLevel } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  const started = performance.now();
  let heard = false, lastVoice = started;
  const done = new Promise((resolve) => {
    node.onaudioprocess = (e) => {
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      chunks.push(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      onLevel?.(rms);
      const now = performance.now();
      if (rms > 0.02) { heard = true; lastVoice = now; }
      if (now - started > maxMs || (heard && now - lastVoice > silenceMs) || (!heard && now - started > noSpeechMs)) resolve();
    };
  });
  src.connect(node);
  node.connect(ctx.destination);
  await done;
  node.disconnect(); src.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  const rate = ctx.sampleRate;
  await ctx.close();
  if (!heard) return "";
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return toBase64(encodeWav(downsample(all, rate)));
}

async function listenWispr(lang, onInterim) {
  onInterim?.("…");
  const audio = await recordUtterance();
  if (!audio) return { text: "", confidence: 0, alternatives: [] };
  onInterim?.("…");
  const l = lang.split("-")[0];
  const res = await fetch("/api/wispr/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio, lang: l }) });
  if (!res.ok) { wispr.failures++; throw new Error("wispr-failed"); }
  const { text } = await res.json();
  wispr.failures = 0;
  onInterim?.(text);
  return { text, confidence: 0, alternatives: text ? [text] : [] };
}

/** Listen once. Same result shape either way: { text, confidence, alternatives }. */
export function listenOnce(lang, onInterim, stopWhen) {
  // The browser recogniser is the first choice (live words, alternatives for "800 vs 1800"). Wispr Flow takes over when the
  // browser has no recogniser, or when the browser's service fails (network / service error), but not for a denied mic.
  if (getRecognition()) {
    return listenBrowser(lang, onInterim, stopWhen).catch((e) => {
      const fatal = ["not-allowed", "service-not-allowed", "audio-capture"].includes(e?.message);
      if (!fatal && wisprActive()) return listenWispr(lang, onInterim);
      throw e;
    });
  }
  if (wisprActive()) {
    return listenWispr(lang, onInterim).catch((e) => {
      if (e.message === "wispr-failed" && getRecognition()) return listenBrowser(lang, onInterim); // this try fell back to the browser
      throw e;
    });
  }
  return listenBrowser(lang, onInterim, stopWhen);
}
