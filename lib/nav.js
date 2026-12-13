// Voice navigation + spoken summaries for workers who cannot read.
// Pure functions (no browser APIs) so they can be tested. A command must be SHORT and contain no
// digits, so a real wage sentence ("8 ghante kaam kiya, 800") is never mistaken for navigation.

const n = (x) => Number(x).toLocaleString("en-IN");

const hasAny = (s, list) => list.some((w) => s.includes(w));

const WORK_WORDS = ["दर्ज", "लिख", "నమోద", "log ", "add ", "save", "record work", "record payment"];

/**
 * @returns null | {type:"stop"|"repeat"|"back"|"help"|"disputes"}
 *        | {type:"route", href, key} | {type:"lang", lang}
 */
export const isCountQuestion = (s) => hasAny(String(s ?? "").toLowerCase(), ["how many", "how much", "number of", "count", "कितने", "कितनी", "कितना", "ఎన్ని", "ఎంత", "kitne", "kitna", "kitni", "enni", "entha"]);

export function detectNav(text) {
  const s = String(text ?? "").toLowerCase().replace(/[.,!?।]/g, " ").replace(/\s+/g, " ").trim();
  if (!s || /\d/.test(s) || s.split(" ").length > 7) return null;

  // "How many are pending?" is a question to answer, not a request to open a page.
  if (isCountQuestion(s)) return null;

  if (hasAny(s, ["logout", "log out", "sign out", "लॉग आउट", "लॉगआउट", "लॉग ऑउट", "बाहर निकल", "లాగ్ అవుట్", "లాగౌట్", "లాగ్అవుట్", "బయటకు"])) return { type: "logout" };

  if (hasAny(s, ["stop", "रुको", "बंद करो", "ఆపు", "ఆపండి", "ruko"])) return { type: "stop" };

  const langWord = hasAny(s, ["language", "भाषा", "భాష", "bhasha", "change", "बदल", "badal", "మార్చ"]);
  if (langWord) {
    if (hasAny(s, ["telugu", "तेलुगु", "తెలుగు"])) return { type: "lang", lang: "te" };
    if (hasAny(s, ["hindi", "हिंदी", "हिन्दी", "హిందీ"])) return { type: "lang", lang: "hi" };
    if (hasAny(s, ["english", "अंग्रेज", "इंग्लिश", "ఇంగ్లీష్"])) return { type: "lang", lang: "en" };
  }

  if (hasAny(s, ["repeat", "again", "dobara", "phir se", "दोबारा", "फिर से", "మళ్లీ", "మళ్ళీ", "మరొకసారి"])) return { type: "repeat" };

  if (hasAny(s, ["reject", "dispute", "disagree", "विवाद", "नामंज़ूर", "नामंजूर", "వివాద", "తిరస్కర", "అంగీకరించ"])) return { type: "disputes" };

  if (hasAny(s, ["go back", "home", "वापस", "पीछे", "होम", "హోమ్", "వెనక్కి", "వెనుకకు"])) return { type: "back" };

  if (hasAny(s, ["help", "मदद", "सहायता", "సహాయం", "సాయం", "madad"])) return { type: "help" };

  if (WORK_WORDS.some((w) => s.includes(w))) return null;

  // "How am I doing this week?" Specific phrases only, so "worked this week for Raju" is never hijacked.
  const flat = s.replace(/़/g, "");
  // "How am I doing": a question word (how) together with a "doing / going / my account" word. "kaam kiya" alone is a wage sentence.
  const HOW = ["how", "कैसे", "कैसा", "कैसी", "kaise", "kaisa", "kaisi", "ఎలా", "ఎలాగ", "ఎట్లా", "ela"];
  const DOING = ["doing", "going", "week", "सारांश", "हिसाब", "हफ्ते", "काम कर रहा", "काम कर रही", "चल रहा", "चल रही", "रहा हूँ", "रहा हूं", "kaam kar", "chal raha", "chal rahi", "hisab", "hisaab", "పని చేస్తున్న", "పని ఎలా", "వారం", "నడుస్తో", "లెక్క"];
  const askingHow = (HOW.some((w) => (w === "ela" ? /(^| )ela( |$)/.test(flat) : flat.includes(w)))) && hasAny(flat, DOING);
  if (askingHow || hasAny(flat, ["insights", "my insights", "weekly summary", "my summary", "my week", "मेरा हिसाब", "मेरी जानकारी", "हफ्ते का हिसाब", "हफ्ते का सारांश", "mera hisab", "mera hisaab", "నా సమాచారం", "వారం సారాంశం", "నా లెక్క"])) {
    return { type: "route", href: "/insights", key: "insights" };
  }

  // "confirmed records" / "pending records": open Records already filtered, not the full list.
  const STATUS_WORDS = {
    confirmed: ["confirmed", "verified", "approved", "कन्फर्म", "पक्का", "पक्के", "पक्की", "मंज़ूर", "मंजूर", "ధృవీకరించ", "కన్ఫర్మ్", "ఆమోదించ", "ధృవీకృత"],
    pending: ["pending", "waiting", "पेंडिंग", "लंबित", "इंतज़ार", "इंतजार", "బాకీ ఉన్న", "పెండింగ్", "వేచి"],
  };
  for (const [status, words] of Object.entries(STATUS_WORDS)) {
    const onRecords = hasAny(s, ["records", "entries", "history", "रिकॉर्ड", "रिकार्ड", "रिकॉर्ड", "రికార్డ్", "రికార్డు", "ఎంట్రీ", "एंट्री"]);
    if (hasAny(s, words) && (onRecords || s.split(" ").length <= 2)) return { type: "route", href: `/records?filter=${status}`, key: `records_${status}`, filter: status };
  }

  if (hasAny(s, ["records", "history", "entries", "yesterday", "रिकॉर्ड", "रिकार्ड", "कल का", "రికార్డ్", "రికార్డు", "నిన్న"])) {
    return { type: "route", href: "/records", key: "records" };
  }
  // A bare "wages" / "my money" (at most 3 words, so a real sentence about wages is never taken for navigation).
  if (s.split(" ").length <= 3 && hasAny(s, ["wages", "my money", "money", "मज़दूरी", "मजदूरी", "मेरा पैसा", "पैसा", "कूली", "కూలీ", "డబ్బు"])) return { type: "route", href: "/wages", key: "wages" };
  if (hasAny(s, ["wages page", "open wages", "go to wages", "wages open", "मज़दूरी खोल", "मजदूरी खोल", "కూలీ ఓపెన్", "కూలీ తెరవ"])) {
    return { type: "route", href: "/wages", key: "wages" };
  }
  return null;
}

export const NAV_MSG = {
  records: { hi: "आपके रिकॉर्ड खोल रहा हूँ।", te: "మీ రికార్డులు తెరుస్తున్నాను.", en: "Opening your records." },
  wages: { hi: "आपकी मज़दूरी खोल रहा हूँ।", te: "మీ కూలీ తెరుస్తున్నాను.", en: "Opening your wages." },
  insights: { hi: "आपकी जानकारी खोल रहा हूँ।", te: "మీ సమాచారం తెరుస్తున్నాను.", en: "Opening your insights." },
  help: { hi: "मदद खोल रहा हूँ।", te: "సహాయం తెరుస్తున్నాను.", en: "Opening help." },
  home: { hi: "मुख्य पृष्ठ पर जा रहा हूँ।", te: "హోమ్‌కు వెళ్తున్నాను.", en: "Going back to the home screen." },
  lang: {
    hi: "अब मैं हिंदी में बोलूँगा।",
    te: "ఇకపై నేను తెలుగులో మాట్లాడతాను.",
    en: "I will now speak in English.",
  },
  records_confirmed: { hi: "ठेकेदार ने जो रिकॉर्ड पक्के किए हैं, वे खोल रहा हूँ।", te: "కాంట్రాక్టర్ ధృవీకరించిన రికార్డులు తెరుస్తున్నాను.", en: "Opening your confirmed records." },
  records_pending: { hi: "इंतज़ार वाले रिकॉर्ड खोल रहा हूँ।", te: "ఆమోదం కోసం వేచి ఉన్న రికార్డులు తెరుస్తున్నాను.", en: "Opening your pending records." },
  logout: { hi: "लॉग आउट कर रहा हूँ।", te: "లాగ్ అవుట్ చేస్తున్నాను.", en: "Logging you out." },
  hint: { hi: "बोलिए: रिकॉर्ड, मज़दूरी, जानकारी, होम, या लॉग आउट।", te: "చెప్పండి: రికార్డులు, కూలీ, సమాచారం, హోమ్, లేదా లాగ్ అవుట్.", en: "Say: records, wages, insights, home, or log out." },
  tapAgain: { hi: "खोलने के लिए फिर से छुएँ।", te: "తెరవడానికి మళ్లీ తాకండి.", en: "Touch again to open." },
  nothingToRepeat: { hi: "दोहराने के लिए कुछ नहीं है।", te: "మళ్లీ చెప్పడానికి ఏమీ లేదు.", en: "There is nothing to repeat yet." },
  noDisputes: { hi: "किसी ठेकेदार ने आपकी कोई एंट्री पर आपत्ति नहीं की है।", te: "ఏ కాంట్రాక్టర్ మీ ఎంట్రీపై అభ్యంతరం చెప్పలేదు.", en: "No contractor has disputed any of your records." },
};

const STATUS = {
  pending: { hi: "ठेकेदार की मंज़ूरी का इंतज़ार है", te: "కాంట్రాక్టర్ ఆమోదం కోసం వేచి ఉంది", en: "waiting for the contractor to approve" },
  confirmed: { hi: "ठेकेदार ने पक्का किया है", te: "కాంట్రాక్టర్ ధృవీకరించారు", en: "verified by the contractor" },
  disputed: { hi: "ठेकेदार सहमत नहीं हैं", te: "కాంట్రాక్టర్ అంగీకరించలేదు", en: "disputed by the contractor" },
};

/** Spoken sentence for one ledger entry. `dateText` is already formatted for speech. */
export function entryMessage(e, dateText) {
  const who = e.contractorName ?? "";
  const st = STATUS[e.status] ?? STATUS.pending;
  const reason = e.status === "disputed" && e.disputeReason ? e.disputeReason : "";
  const isWork = e.kind === "work";
  return {
    hi: `${dateText}, ${who} के ${isWork ? "लिए काम" : e.isAdvance ? "से पेशगी" : "से भुगतान"}, ${n(e.amount)} रुपये। ${st.hi}।${reason ? ` ठेकेदार ने कहा: ${reason}।` : ""}`,
    te: `${dateText}, ${who} ${isWork ? "కోసం పని" : e.isAdvance ? "నుండి అడ్వాన్స్" : "నుండి చెల్లింపు"}, ${n(e.amount)} రూపాయలు. ${st.te}.${reason ? ` కాంట్రాక్టర్ చెప్పింది: ${reason}.` : ""}`,
    en: `${dateText}: ${isWork ? `work for ${who}` : e.isAdvance ? `advance from ${who}` : `payment from ${who}`}, ${n(e.amount)} rupees, ${st.en}.${reason ? ` The contractor says: ${reason}.` : ""}`,
  };
}

/** Why was my record rejected? Reads each disputed entry's reason. */
export function disputesMessage(entries, dateText = (d) => d) {
  const list = entries.filter((e) => e.status === "disputed");
  if (list.length === 0) return NAV_MSG.noDisputes;
  const parts = list.slice(0, 3).map((e) => entryMessage(e, dateText(e.date)));
  return { hi: parts.map((p) => p.hi).join(" "), te: parts.map((p) => p.te).join(" "), en: parts.map((p) => p.en).join(" ") };
}

/** One-breath summary for the My wages page. */
export function wagesMessage(s) {
  const c = s.confirmed;
  return {
    hi: `आपने ${n(c.earned)} रुपये कमाए। आपको ${n(c.paid)} रुपये मिल चुके हैं। ठेकेदारों से अभी ${n(c.balance)} रुपये बाकी हैं।`,
    te: `మీరు ${n(c.earned)} రూపాయలు సంపాదించారు. మీకు ${n(c.paid)} రూపాయలు అందాయి. కాంట్రాక్టర్ల నుండి ఇంకా ${n(c.balance)} రూపాయలు రావాలి.`,
    en: `You have earned ${n(c.earned)} rupees. You have received ${n(c.paid)} rupees. Your contractors still owe you ${n(c.balance)} rupees.`,
  };
}

// Spoken prompts for the login / sign-up screens (speaker buttons next to the fields).
export const LOGIN_MSG = {
  login: {
    hi: "लॉग इन करने के लिए अपना मोबाइल नंबर और पासवर्ड डालिए।",
    te: "లాగిన్ అవ్వడానికి మీ మొబైల్ నంబర్ మరియు పాస్‌వర్డ్ ఇవ్వండి.",
    en: "To log in, enter your mobile number and password.",
  },
  signup: {
    hi: "खाता बनाने के लिए पहले चुनिए कि आप मज़दूर हैं या ठेकेदार। फिर अपना नाम, मोबाइल नंबर और पासवर्ड डालिए।",
    te: "ఖాతా సృష్టించడానికి ముందు మీరు కూలీనా లేదా కాంట్రాక్టరా అని ఎంచుకోండి. తర్వాత మీ పేరు, మొబైల్ నంబర్ మరియు పాస్‌వర్డ్ ఇవ్వండి.",
    en: "To create an account, first choose whether you are a worker or a contractor. Then enter your name, mobile number and password.",
  },
  welcome: (name) => ({ hi: `स्वागत है ${name}।`, te: `స్వాగతం ${name}.`, en: `Welcome ${name}.` }),
  loggedOut: { hi: "आप बाहर हो गए हैं। फिर मिलेंगे।", te: "మీరు లాగ్ అవుట్ అయ్యారు. మళ్లీ కలుద్దాం.", en: "You are logged out. See you again." },
};

/** One spoken line when a page opens, so a worker who cannot read knows where they are. */
export const PAGE_MSG = {
  "/": { hi: "यह होम स्क्रीन है। माइक दबाकर बोलिए।", te: "ఇది హోమ్ స్క్రీన్. మైక్ నొక్కి మాట్లాడండి.", en: "This is the home screen. Press the mic and speak." },
  "/records": { hi: "आप अपने रिकॉर्ड देख रहे हैं।", te: "మీరు మీ రికార్డులు చూస్తున్నారు.", en: "You are on your records." },
  "/wages": { hi: "आप अपनी मज़दूरी देख रहे हैं।", te: "మీరు మీ కూలీ చూస్తున్నారు.", en: "You are on your wages." },
  "/insights": { hi: "आप अपनी जानकारी देख रहे हैं।", te: "మీరు మీ సమాచారం చూస్తున్నారు.", en: "You are on your insights." },
  "/help": { hi: "यह मदद का पन्ना है।", te: "ఇది సహాయం పేజీ.", en: "This is the help page." },
  "/contractor": { hi: "यह ठेकेदार का पन्ना है।", te: "ఇది కాంట్రాక్టర్ పేజీ.", en: "This is the contractor page." },
};
