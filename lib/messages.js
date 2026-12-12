// Spoken replies in three languages: hi (Hindi), te (Telugu), en (English).
// Every reply is { hi, te, en }. The UI shows and speaks the worker's chosen language
// and shows the English line underneath for anyone helping (supervisor, judge).
import { dateFromString } from "./parser.js";

export const LANGS = {
  hi: { label: "हिन्दी", recog: "hi-IN" },
  te: { label: "తెలుగు", recog: "te-IN" },
  en: { label: "English", recog: "en-IN" },
};

const n = (x) => Number(x).toLocaleString("en-IN");
const rupeesEn = (x) => `₹${n(x)}`;

const daysHi = (d) => (d === 0.5 ? "आधा दिन" : d === 1 ? "एक दिन" : `${d} दिन`);
const daysTe = (d) => (d === 0.5 ? "అర రోజు" : d === 1 ? "ఒక రోజు" : `${d} రోజులు`);
const daysEn = (d) => (d === 1 ? "1 day" : `${d} days`);

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "आज" / "ఈ రోజు" / "today", relative to the worker's own today (sent by the browser, not the server's clock).
function whenLabel(date, today) {
  const t = dateFromString(today);
  const y = new Date(t);
  y.setDate(y.getDate() - 1);
  if (date === iso(t)) return { hi: "आज", te: "ఈ రోజు", en: "today" };
  if (date === iso(y)) return { hi: "कल", te: "నిన్న", en: "yesterday" };
  return { hi: date, te: date, en: `on ${date}` };
}

export function confirmPrompt(p, today) {
  const w = whenLabel(p.date, today ?? p.date);
  const who = p.contractorName ?? "";
  if (p.intent === "work") {
    const hi = `${w.hi} ${who} के लिए ${p.hours ? `${p.hours} घंटे` : daysHi(p.days)} काम किया। मज़दूरी ${n(p.rate)} रुपये, कुल ${n(p.amount)} रुपये। क्या यह सही है? हाँ या नहीं बोलिए।`;
    const te = `${w.te} ${who} కోసం ${p.hours ? `${p.hours} గంటలు` : daysTe(p.days)} పని చేశారు. కూలీ ${n(p.rate)} రూపాయలు, మొత్తం ${n(p.amount)} రూపాయలు. సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`;
    const en = `${w.en[0].toUpperCase()}${w.en.slice(1)} you worked ${p.hours ? `${p.hours} hours` : daysEn(p.days)} for ${who}. Daily wage ${rupeesEn(p.rate)}, total ${rupeesEn(p.amount)}. Is this correct? Say yes or no.`;
    return { hi, te, en };
  }
  if (p.intent === "payment") {
    return {
      hi: `${w.hi} ${who} ने ${p.isAdvance ? "एडवांस में " : ""}${n(p.amount)} रुपये दिए। क्या यह सही है? हाँ या नहीं बोलिए।`,
      te: `${w.te} ${who} ${p.isAdvance ? "అడ్వాన్స్‌గా " : ""}${n(p.amount)} రూపాయలు ఇచ్చారు. సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`,
      en: `${w.en[0].toUpperCase()}${w.en.slice(1)} ${who} paid you ${p.isAdvance ? "an advance of " : ""}${rupeesEn(p.amount)}. Is this correct? Say yes or no.`,
    };
  }
  return null;
}

// One question at a time, for the first thing that is missing.
export function askMissing(field) {
  if (field === "contractor") {
    return { hi: "ठेकेदार का नाम क्या है?", te: "కాంట్రాక్టర్ పేరు ఏమిటి?", en: "What is the contractor's name?" };
  }
  if (field === "amount") {
    return { hi: "कितने रुपये मिले? रकम बोलिए।", te: "ఎంత డబ్బు వచ్చింది? మొత్తం చెప్పండి.", en: "How much did you receive? Please say the amount." };
  }
  if (field === "rate") {
    return { hi: "मज़दूरी कितनी है? जैसे: आठ सौ रुपये।", te: "కూలీ ఎంత? ఉదాహరణ: ఎనిమిది వందల రూపాయలు.", en: "What is the daily wage? For example: eight hundred rupees." };
  }
  return MSG.notUnderstood;
}

// The recogniser was unsure between two readings of a number (800 or 1800).
export function ambiguousNumber(field, [a, b]) {
  const isRate = field === "rate";
  return {
    hi: `${isRate ? "मज़दूरी" : "रकम"} ${n(a)} रुपये है या ${n(b)} रुपये?`,
    te: `${isRate ? "కూలీ" : "మొత్తం"} ${n(a)} రూపాయలా లేక ${n(b)} రూపాయలా?`,
    en: `Is the ${isRate ? "daily wage" : "amount"} ${n(a)} rupees or ${n(b)} rupees?`,
  };
}

/**
 * Balance for one contractor (when named) or for each contractor.
 * Only confirmed entries make the balance. Pending entries are worker-reported and are said separately.
 */
export function balanceMessage(s, contractorId) {
  const list = contractorId ? s.byContractor.filter((c) => c.contractorId === contractorId) : s.byContractor;
  if (list.length === 0) return MSG.noEntries;

  const hi = [];
  const te = [];
  const en = [];
  let pending = 0;
  let disputed = 0;
  for (const c of list) {
    const bal = c.confirmed.balance;
    hi.push(bal >= 0 ? `${c.name} से आपके ${n(bal)} रुपये बाकी हैं।` : `${c.name} से आपने ${n(-bal)} रुपये ज़्यादा लिए हैं।`);
    te.push(bal >= 0 ? `${c.name} నుండి మీకు ${n(bal)} రూపాయలు రావాలి.` : `${c.name} నుండి మీరు ${n(-bal)} రూపాయలు ఎక్కువ తీసుకున్నారు.`);
    en.push(bal >= 0 ? `${c.name} owes you ${rupeesEn(bal)}.` : `You have taken ${rupeesEn(-bal)} extra from ${c.name}.`);
    pending += c.pending.count;
    disputed += c.disputed.count;
  }
  if (pending > 0) {
    hi.push(`${pending} एंट्री अभी पुष्टि का इंतज़ार कर रही हैं, वे इस हिसाब में नहीं गिनी गईं।`);
    te.push(`${pending} ఎంట్రీలు నిర్ధారణ కోసం వేచి ఉన్నాయి, అవి ఈ లెక్కలో చేర్చలేదు.`);
    en.push(`${pending} ${pending === 1 ? "entry is" : "entries are"} still waiting for confirmation and ${pending === 1 ? "is" : "are"} not counted.`);
  }
  if (disputed > 0) {
    hi.push(`${disputed} एंट्री पर विवाद है।`);
    te.push(`${disputed} ఎంట్రీలపై వివాదం ఉంది.`);
    en.push(`${disputed} ${disputed === 1 ? "entry is" : "entries are"} disputed.`);
  }
  return { hi: hi.join(" "), te: te.join(" "), en: en.join(" ") };
}

export const MSG = {
  saved: {
    hi: "दर्ज हो गया।",
    te: "నమోదైంది.",
    en: "Saved.",
  },
  cancelled: {
    hi: "ठीक है, रद्द किया। फिर से बोलिए।",
    te: "సరే, రద్దు చేశాను. మళ్ళీ చెప్పండి.",
    en: "Cancelled. Please say it again.",
  },
  duplicate: {
    hi: "इस दिन की यह एंट्री पहले से दर्ज है।",
    te: "ఈ రోజు ఎంట్రీ ఇప్పటికే నమోదైంది.",
    en: "An entry for that day is already recorded.",
  },
  nothingHeard: {
    hi: "कुछ सुनाई नहीं दिया। फिर से बोलिए।",
    te: "ఏమీ వినిపించలేదు. మళ్ళీ చెప్పండి.",
    en: "I heard nothing. Please try again.",
  },
  unclear: {
    hi: "माफ़ कीजिए, आवाज़ साफ़ नहीं आई। कृपया दोबारा बोलिए।",
    te: "క్షమించండి, స్వరం స్పష్టంగా లేదు. దయచేసి మళ్ళీ చెప్పండి.",
    en: "Sorry, I couldn't hear that clearly. Please say it again.",
  },
  sayYesNo: {
    hi: "कृपया हाँ या नहीं बोलिए। बदलना हो तो सही रकम बोलिए।",
    te: "దయచేసి అవును లేదా కాదు అనండి. మార్చాలంటే సరైన మొత్తం చెప్పండి.",
    en: "Please say yes or no. To change something, say the right value.",
  },
  notUnderstood: {
    hi: "मैं समझ नहीं पाया। जैसे बोलिए: आज राजू के लिए 8 घंटे काम किया, मज़दूरी 800 रुपये है।",
    te: "నాకు అర్థం కాలేదు. ఇలా చెప్పండి: ఈ రోజు రాజు కోసం 8 గంటలు పని చేశాను, కూలీ 800 రూపాయలు.",
    en: "Sorry, I didn't catch that. Try: “aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai”.",
  },
  noEntries: {
    hi: "अभी कोई एंट्री नहीं है।",
    te: "ఇంకా ఎంట్రీలు లేవు.",
    en: "There are no entries yet.",
  },
  askShare: (name) => ({
    hi: `क्या आप ${name} को पुष्टि का लिंक भेजना चाहते हैं?`,
    te: `${name} కు నిర్ధారణ లింక్ పంపాలా?`,
    en: `Do you want to send a confirmation link to ${name}?`,
  }),
  linkReady: {
    hi: "लिंक तैयार है। यह 7 दिन तक चलेगा। WhatsApp से भेजिए या कॉपी कीजिए।",
    te: "లింక్ సిద్ధంగా ఉంది. ఇది 7 రోజులు చెల్లుతుంది. WhatsApp లో పంపండి లేదా కాపీ చేయండి.",
    en: "The link is ready and works for 7 days. Share it on WhatsApp or copy it.",
  },
  noLink: {
    hi: "ठीक है, लिंक नहीं भेजा। एंट्री पुष्टि का इंतज़ार करेगी।",
    te: "సరే, లింక్ పంపలేదు. ఎంట్రీ నిర్ధారణ కోసం వేచి ఉంటుంది.",
    en: "OK, no link sent. The entry stays pending.",
  },
  greeting: (name) => ({
    hi: `नमस्ते ${name}। काम दर्ज करने, भुगतान दर्ज करने या हिसाब देखने के लिए बटन दबाइए।`,
    te: `నమస్కారం ${name}. పని నమోదు, చెల్లింపు నమోదు లేదా లెక్క చూడటానికి బటన్ నొక్కండి.`,
    en: `Hello ${name}. Press a button to record work, record a payment, or check your balance.`,
  }),
  promptWork: {
    hi: "बोलिए: आज किस ठेकेदार के लिए कितने घंटे काम किया, और मज़दूरी कितनी है?",
    te: "చెప్పండి: ఈ రోజు ఏ కాంట్రాక్టర్ కోసం ఎన్ని గంటలు పని చేశారు, కూలీ ఎంత?",
    en: "Say which contractor you worked for, how many hours, and your daily wage.",
  },
  promptPayment: {
    hi: "बोलिए: किस ठेकेदार ने कितने रुपये दिए?",
    te: "చెప్పండి: ఏ కాంట్రాక్టర్ ఎంత డబ్బు ఇచ్చారు?",
    en: "Say which contractor paid you, and how much.",
  },
  promptBalance: {
    hi: "किस ठेकेदार का हिसाब चाहिए? नाम बोलिए, या सबका हिसाब सुनने के लिए 'सबका' बोलिए।",
    te: "ఏ కాంట్రాక్టర్ లెక్క కావాలి? పేరు చెప్పండి, లేదా అందరి లెక్క కోసం 'అందరివీ' అనండి.",
    en: "Which contractor's balance do you want? Say a name, or say “all”.",
  },
};

// Screen text that depends on the chosen language.
export const UI = {
  hi: {
    heroTitle: ["बोलिए, ", "हिसाब", " दर्ज हो जाएगा"],
    heroSub: "अपने दिन का काम या मिला पैसा बोलिए। ठेकेदार उसे पुष्ट करता है, ताकि कोई मुकर न सके।",
    chips: ["“आज राजू के लिए 8 घंटे काम किया, मज़दूरी 800 रुपये”", "“राजू ने मुझे कल 2000 रुपये दिए”", "“राजू से कितने बाकी हैं?”"],
    mic: { idle: "बोलने के लिए दबाएँ", listening: "सुन रहा हूँ…", thinking: "समझ रहा हूँ…", confirming: "पक्का करें" },
    actions: { work: "मेरा काम लिखें", payment: "मेरा पैसा लिखें", balance: "मेरी मज़दूरी देखें" },
    listenYn: "🎤 सुन रहा हूँ… जवाब बोलिए (listening for your answer)",
    yes: "हाँ / Yes", no: "नहीं / No",
    placeholder: "या यहाँ लिखें: aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye",
  },
  te: {
    heroTitle: ["చెప్పండి, ", "లెక్క", " నమోదవుతుంది"],
    heroSub: "ఈ రోజు పని లేదా అందిన డబ్బు చెప్పండి. కాంట్రాక్టర్ నిర్ధారిస్తారు, కాబట్టి ఎవరూ కాదనలేరు.",
    chips: ["“ఈ రోజు రాజు కోసం 8 గంటలు పని చేశాను, కూలీ 800”", "“రాజు నాకు నిన్న 2000 రూపాయలు ఇచ్చారు”", "“రాజు నుండి ఎంత రావాలి?”"],
    mic: { idle: "మాట్లాడటానికి నొక్కండి", listening: "వింటున్నాను…", thinking: "అర్థం చేసుకుంటున్నాను…", confirming: "నిర్ధారించండి" },
    actions: { work: "నా పని నమోదు", payment: "నా చెల్లింపు నమోదు", balance: "నా కూలీ చూడండి" },
    listenYn: "🎤 వింటున్నాను… మీ సమాధానం చెప్పండి (listening for your answer)",
    yes: "అవును / Yes", no: "కాదు / No",
    placeholder: "లేదా ఇక్కడ టైప్ చేయండి: ee roju Raju kosam 8 gantalu pani chesanu, kuli 800",
  },
  en: {
    heroTitle: ["Speak, and your ", "record", " is saved"],
    heroSub: "Just speak. We'll record your work, and your contractor verifies it.",
    chips: ["“worked 8 hours for Raju, daily wage 800 rupees”", "“Raju paid me 2000 rupees yesterday”", "“how much does Raju owe me?”"],
    mic: { idle: "Tap to speak", listening: "I'm listening…", thinking: "Understanding your request…", confirming: "Confirm" },
    actions: { work: "Log my work", payment: "Log my payment", balance: "Check my wages" },
    listenYn: "🎤 Listening for your answer…",
    yes: "Yes", no: "No",
    placeholder: "Or type here: worked 8 hours for Raju, daily wage 800 rupees",
  },
};
