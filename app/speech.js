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
