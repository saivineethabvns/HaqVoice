// Offline answers to common questions, from the worker's own insights. No AI, no network, no cost.
// This is the safety net for when the AI assistant is off or unavailable (no key, no credit, no internet).
// It cannot answer "anything": only the topics below. The AI assistant (lib/assistant.js) covers the open-ended rest.
import { alertText, summaryText } from "./insights-text.js";

const n = (x) => Number(x).toLocaleString("en-IN");
const inr = (x) => `₹${n(x)}`;
const clean = (s) => String(s ?? "").toLowerCase().normalize("NFC").replace(/़/g, "").replace(/[.,!?।]/g, " ").replace(/\s+/g, " ").trim();
const has = (s, list) => list.some((w) => s.includes(w));

const QUESTION = [
  "how", "what", "which", "who", "when", "why", "where", "am i", "do i", "if i ", "did i ", "did ", "can you", "tell me", "show me",
  "कैसे", "कैसा", "कैसी", "कितना", "कितने", "कितनी", "कौन", "क्या", "क्यों", "कब", "बताओ", "बताइए", "बताइये", "बता दो",
  "ఎలా", "ఎంత", "ఎవరు", "ఏమిటి", "ఏంటి", "ఎందుకు", "ఎప్పుడు", "చెప్పు", "చెప్పండి",
  "kaise", "kaisa", "kitna", "kitne", "kaun", "kya", "kyun", "kab", "batao", "bataiye", "entha", "enta", "ela ", "evaru", "cheppu",
];

/** A sentence that asks something (and does not contain numbers, so a real wage sentence is never taken for a question). */
export function isQuestion(text) {
  const s = clean(text);
  if (!s) return false;
  const asks = String(text).includes("?") || has(s + " ", QUESTION);
  // A sentence with numbers is a wage record ("Raju 500 diye"), unless it clearly asks ("how much did I earn in the last 15 days").
  return asks && (!/\d/.test(s) || /^(how|what|which|who|when|why|if|did|do|am|can|कितना|कितने|क्या|कौन|ఎంత|ఏ|kitna|kya)\b/.test(s) || String(text).includes("?"));
}

const TERMS = {
  earn: ["earn", "income", "made", "kamaya", "kamai", "कमाया", "कमाई", "कमाए", "कमा ", "సంపాదించ", "సంపాదన", "ఆదాయ"],
  week: ["week", "हफ्ते", "हफ्ता", "सप्ताह", "hafte", "hafta", "వారం", "వారము"],
  month: ["month", "महीने", "महीना", "mahine", "mahina", "నెల"],
  slow: ["slow", "late", "delay", "worst", "reliab", "trust", "cheat", "देर", "लेट", "भरोसा", "धोखा", "सबसे बुरा", "ఆలస్య", "నమ్మ", "మోసం", "bharosa", "dhokha"],
  dispute: ["dispute", "reject", "complain", "शिकायत", "आपत्ति", "विवाद", "नामंज़ूर", "नामंजूर", "ఫిర్యాదు", "వివాద", "అభ్యంతర", "తిరస్కర", "shikayat", "shikayath", "aapatti", "apatti", "aapti", "vivad", "namanzoor", "namanjoor"],
  pending: ["pending", "waiting", "approve", "इंतज़ार", "इंतजार", "मंज़ूरी", "मंजूरी", "ఆమోదం", "వేచి", "intezaar"],
  alert: ["problem", "issue", "warning", "alert", "attention", "careful", "worry", "समस्या", "दिक्कत", "परेशानी", "ध्यान", "सावधान", "సమస్య", "హెచ్చరిక", "జాగ్రత్త"],
  status: ["doing", "going", "summary", "insight", "report", "progress", "overall", "हिसाब", "सारांश", "रिपोर्ट", "hisab", "hisaab", "लेखा", "లెక్క", "సారాంశం", "లెక్కలు"],
  how: ["how", "कैसे", "कैसा", "कैसी", "kaise", "kaisa", "kaisi", "ఎలా", "ఎట్లా"],
  doing: ["काम कर रहा", "काम कर रही", "चल रहा", "चल रही", "रहा हूँ", "रहा हूं", "kaam kar", "chal raha", "chal rahi", "పని చేస్తున్న", "నడుస్తో", "week", "हफ्ते", "వారం"],
  help: ["what can you", "what do you do", "क्या कर सकते", "क्या कर सकती", "क्या-क्या", "ఏమి చేయగలవు", "ఏం చేయగలవు"],
};

const say = (hi, te, en) => ({ hi, te, en });

function earnings(i) {
  const t = i.thisWeek, m = i.last30;
  return say(
    `इस हफ़्ते ${t.days} दिन काम, ${inr(t.earned)} की कमाई। पिछले 30 दिन में ${n(m.days)} दिन काम, ${inr(m.earned)}।`,
    `ఈ వారం ${t.days} రోజులు పని, ${inr(t.earned)} సంపాదన. గత 30 రోజుల్లో ${n(m.days)} రోజులు పని, ${inr(m.earned)}.`,
    `This week: ${t.days} ${t.days === 1 ? "day" : "days"} of work, ${inr(t.earned)} earned. Last 30 days: ${n(m.days)} days, ${inr(m.earned)}.`
  );
}

function ranking(i) {
  const rated = i.contractors.filter((c) => c.grade !== "new");
  const list = (rated.length ? rated : i.contractors).slice().sort((a, b) => a.score - b.score);
  const c = list[0];
  if (!c) return null;
  const gap = c.balance > 0 ? c.balance : 0;
  return say(
    `सबसे ज़्यादा ध्यान ${c.name} पर रखिए: भरोसा स्कोर ${c.score}, ${c.paidPct ?? 0}% चुकाया, ${inr(gap)} बाकी, ${c.disputed} आपत्तियाँ।`,
    `${c.name} పై ఎక్కువ శ్రద్ధ పెట్టండి: నమ్మక స్కోర్ ${c.score}, ${c.paidPct ?? 0}% చెల్లించారు, ${inr(gap)} బాకీ, ${c.disputed} వివాదాలు.`,
    `Keep the closest eye on ${c.name}: reliability score ${c.score}, ${c.paidPct ?? 0}% paid, ${inr(gap)} owed, ${c.disputed} disputes.`
  );
}

function disputes(i) {
  if (!i.disputeReasons.length) return say("किसी ने आपकी कोई एंट्री पर आपत्ति नहीं की है।", "ఎవరూ మీ ఎంట్రీలపై అభ్యంతరం చెప్పలేదు.", "Nobody has disputed any of your entries.");
  const d = i.disputeReasons[0];
  const more = i.disputeReasons.length - 1;
  return say(
    `${d.contractorName} ने ${d.date} की ${inr(d.amount)} की एंट्री पर कहा: ${d.reason}।${more > 0 ? ` ${more} और आपत्तियाँ हैं।` : ""}`,
    `${d.contractorName} ${d.date} నాటి ${inr(d.amount)} ఎంట్రీపై చెప్పారు: ${d.reason}.${more > 0 ? ` ఇంకా ${more} వివాదాలు ఉన్నాయి.` : ""}`,
    `${d.contractorName} disputed the ${inr(d.amount)} entry from ${d.date}: ${d.reason}.${more > 0 ? ` ${more} more ${more === 1 ? "dispute" : "disputes"}.` : ""}`
  );
}

function pending(i) {
  const waiting = i.contractors.filter((c) => c.pending > 0);
  const total = waiting.reduce((s, c) => s + c.pending, 0);
  if (!total) return say("कोई एंट्री मंज़ूरी का इंतज़ार नहीं कर रही।", "ఏ ఎంట్రీ ఆమోదం కోసం వేచి లేదు.", "No entries are waiting for approval.");
  const names = waiting.map((c) => c.name).join(", ");
  const oldest = Math.max(...waiting.map((c) => c.oldestPendingDays));
  return say(
    `${total} एंट्री मंज़ूरी का इंतज़ार कर रही हैं (${names}), सबसे पुरानी ${oldest} दिन से।`,
    `${total} ఎంట్రీలు ఆమోదం కోసం వేచి ఉన్నాయి (${names}), పాతది ${oldest} రోజులుగా.`,
    `${total} ${total === 1 ? "entry is" : "entries are"} waiting for approval (${names}), the oldest for ${oldest} days.`
  );
}

function alerts(i, lang) {
  const real = i.alerts.filter((a) => a.severity !== "info").slice(0, 3);
  if (!real.length) return say("अभी कोई चेतावनी नहीं है। सब ठीक चल रहा है।", "ప్రస్తుతం హెచ్చరికలు లేవు. అంతా బాగుంది.", "No warnings right now. Everything looks fine.");
  const join = (l) => real.map((a) => alertText(a, l)).join(" ");
  return say(join("hi"), join("te"), join("en"));
}

const HELP = say(
  "आप पूछ सकते हैं: इस हफ़्ते कितना कमाया, किस ठेकेदार पर ध्यान रखूँ, किसने आपत्ति की, क्या मंज़ूरी बाकी है, या मेरा हाल कैसा है। काम या भुगतान बोलकर दर्ज भी कर सकते हैं।",
  "మీరు అడగవచ్చు: ఈ వారం ఎంత సంపాదించాను, ఏ కాంట్రాక్టర్‌పై జాగ్రత్త, ఎవరు అభ్యంతరం చెప్పారు, ఆమోదం బాకీ ఉందా, లేదా నా పరిస్థితి ఎలా ఉంది. పని లేదా చెల్లింపు చెప్పి నమోదు కూడా చేయవచ్చు.",
  "You can ask: how much I earned this week, which contractor to watch, who disputed an entry, what is waiting for approval, or how I am doing. You can also record work or a payment by speaking."
);

/**
 * @param {object} p  { text, insights (buildInsights output), name }
 * @returns {{hi,te,en} | null}  null when the topic is not one this module knows
 */
export function answerLocal({ text, insights, name = "" }) {
  const s = clean(text);
  if (!s || !insights) return null;
  if (has(s, TERMS.help)) return HELP;
  if (has(s, TERMS.earn)) return earnings(insights);
  if (has(s, TERMS.dispute)) return disputes(insights);
  if (has(s, TERMS.pending)) return pending(insights);
  if (has(s, TERMS.slow)) return ranking(insights);
  if (has(s, TERMS.alert)) return alerts(insights);
  if (has(s, TERMS.status) || (has(s, TERMS.how) && has(s, TERMS.doing))) {
    return say(summaryText(insights, name, "hi"), summaryText(insights, name, "te"), summaryText(insights, name, "en"));
  }
  return null;
}
