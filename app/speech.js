// Browser text-to-speech helpers (Web Speech API).

// True when we know the browser has NO voice for this language (an empty list means "not loaded yet").
export function missingVoice(lang) {
  if (typeof window === "undefined" || !window.speechSynthesis) return true;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return false;
  const prefix = lang.split("-")[0].toLowerCase();
  return !voices.some((v) => v.lang.toLowerCase().startsWith(prefix));
}

export function speak(text, lang) {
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
  if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
}

// ---------- speech recognition ----------

export function getRecognition() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Listen once. Resolves { text, confidence, alternatives }. `onInterim` receives the live transcript.
 * confidence is 0 when the browser did not report one (never treat 0 as "unsure").
 */
export function listenOnce(lang, onInterim) {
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
