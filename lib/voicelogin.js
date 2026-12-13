// Voice login helpers (pure, testable). The worker speaks a mobile number and a password; the browser's speech
// recogniser turns it into text, and these functions turn that text into digits.

const D = {
  0: ["zero", "shunya", "sunna", "शून्य", "ज़ीरो", "जीरो", "సున్నా", "జీరో", "o"],
  1: ["one", "ek", "एक", "ఒకటి", "ఒక్కటి", "okati"],
  2: ["two", "do", "दो", "రెండు", "rendu"],
  3: ["three", "teen", "tin", "तीन", "మూడు", "moodu"],
  4: ["four", "char", "chaar", "चार", "నాలుగు", "nalugu"],
  5: ["five", "paanch", "panch", "पांच", "पाँच", "ఐదు", "aidu"],
  6: ["six", "chhe", "chhah", "cheh", "छह", "छः", "छे", "ఆరు", "aaru"],
  7: ["seven", "saat", "सात", "ఏడు", "edu"],
  8: ["eight", "aath", "आठ", "ఎనిమిది", "enimidi"],
  9: ["nine", "nau", "नौ", "తొమ్మిది", "tommidi"],
};
const WORD_TO_DIGIT = new Map(Object.entries(D).flatMap(([d, ws]) => ws.map((w) => [w, d])));
const REPEAT = { double: 2, डबल: 2, triple: 3, ट्रिपल: 3 };
const NATIVE_DIGITS = { "०": 0, "१": 1, "२": 2, "३": 3, "४": 4, "५": 5, "६": 6, "७": 7, "८": 8, "९": 9, "౦": 0, "౧": 1, "౨": 2, "౩": 3, "౪": 4, "౫": 5, "౬": 6, "౭": 7, "౮": 8, "౯": 9 };

const clean = (text) => String(text ?? "").toLowerCase().normalize("NFC").replace(/[०-९౦-౯]/g, (c) => String(NATIVE_DIGITS[c])).replace(/[.,!?।]/g, " ");

/** "nine zero zero double zero one" -> "9000001"; digits and digit words both work. */
export function spokenDigits(text) {
  let out = "";
  let repeat = 1;
  for (const tok of clean(text).split(/\s+/).filter(Boolean)) {
    if (/^\d+$/.test(tok)) { out += tok; repeat = 1; continue; }
    if (REPEAT[tok]) { repeat = REPEAT[tok]; continue; }
    const d = WORD_TO_DIGIT.get(tok);
    if (d !== undefined) { out += d.repeat(repeat); repeat = 1; }
  }
  return out;
}

/** A valid 10-digit Indian mobile number from speech, or null. */
export function spokenPhone(text) {
  let d = spokenDigits(text);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2); // browser-safe copy of normalizePhone (auth.js is server-only)
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** A spoken password: spaces removed, digit words turned into digits ("haq voice one" -> "haqvoice1"). */
export function spokenPassword(text) {
  return clean(text)
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => (/^\d+$/.test(tok) ? tok : WORD_TO_DIGIT.has(tok) && tok !== "o" ? WORD_TO_DIGIT.get(tok) : tok))
    .join("");
}

/** A spoken 4-digit PIN ("one two three four" -> "1234"), or null. */
export function spokenPin(text) {
  const d = spokenDigits(text);
  return /^\d{4}$/.test(d) ? d : null;
}

/** Digits spaced out so a speech synthesiser reads them one by one. */
export const readDigits = (phone) => phone.split("").join(" ");

export const VOICE_LOGIN = {
  askPhone: { hi: "अपना मोबाइल नंबर बोलिए।", te: "మీ మొబైల్ నంబర్ చెప్పండి.", en: "Please say your mobile number." },
  badPhone: { hi: "नंबर समझ नहीं आया। 10 अंक एक-एक करके बोलिए।", te: "నంబర్ అర్థం కాలేదు. 10 అంకెలను ఒక్కొక్కటిగా చెప్పండి.", en: "I could not get that number. Say the 10 digits one by one." },
  confirmPhone: (digits) => ({ hi: `आपका नंबर ${digits}। सही है? हाँ या ना बोलिए।`, te: `మీ నంబర్ ${digits}. సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`, en: `Your number is ${digits}. Is that right? Say yes or no.` }),
  askPin: { hi: "अब अपना 4 अंकों का पिन एक-एक अंक करके बोलिए।", te: "ఇప్పుడు మీ 4 అంకెల పిన్‌ను ఒక్కొక్క అంకెగా చెప్పండి.", en: "Now say your 4-digit PIN, one digit at a time." },
  noPin: { hi: "पिन समझ नहीं आया। चार अंक बोलिए।", te: "పిన్ అర్థం కాలేదు. నాలుగు అంకెలు చెప్పండి.", en: "I did not get the PIN. Say four digits." },
  askPassword: { hi: "अब अपना पासवर्ड बोलिए। आसपास कोई सुन रहा हो तो टाइप कीजिए।", te: "ఇప్పుడు మీ పాస్‌వర్డ్ చెప్పండి. ఎవరైనా వింటుంటే టైప్ చేయండి.", en: "Now say your password. If someone can hear you, type it instead." },
  noPassword: { hi: "पासवर्ड सुनाई नहीं दिया।", te: "పాస్‌వర్డ్ వినపడలేదు.", en: "I did not hear a password." },
  tooMany: { hi: "समझ नहीं पाया। कृपया टाइप कीजिए।", te: "అర్థం కాలేదు. దయచేసి టైప్ చేయండి.", en: "I could not understand. Please type instead." },
  noMic: { hi: "इस ब्राउज़र में आवाज़ से लॉगिन नहीं चलता। Chrome या Edge इस्तेमाल कीजिए।", te: "ఈ బ్రౌజర్‌లో వాయిస్ లాగిన్ పనిచేయదు. Chrome లేదా Edge వాడండి.", en: "Voice login does not work in this browser. Use Chrome or Edge." },
  loggingIn: { hi: "लॉग इन कर रहा हूँ।", te: "లాగిన్ అవుతున్నాను.", en: "Logging you in." },
};
