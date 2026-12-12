// Sentences for insights, in the worker's language. Used for the page, the spoken summary and the WhatsApp share.
const n = (x) => Number(x).toLocaleString("en-IN");
const inr = (x) => `₹${n(x)}`;

export const ALERT_TEXT = {
  stale_pending: {
    en: (a) => `${a.name} has not answered ${a.n} ${a.n === 1 ? "entry" : "entries"} for ${a.days} days. Send the link again.`,
    hi: (a) => `${a.name} ने ${a.n} एंट्री पर ${a.days} दिन से जवाब नहीं दिया। लिंक फिर भेजिए।`,
    te: (a) => `${a.name} ${a.n} ఎంట్రీలపై ${a.days} రోజులుగా స్పందించలేదు. లింక్ మళ్లీ పంపండి.`,
  },
  unpaid: {
    en: (a) => `${a.name} owes you ${inr(a.amount)}. ${a.neverPaid ? "Nothing paid yet" : `Last payment ${a.days} days ago`}.`,
    hi: (a) => `${a.name} से ${inr(a.amount)} बाकी हैं। ${a.neverPaid ? "अभी तक कुछ नहीं मिला" : `आख़िरी भुगतान ${a.days} दिन पहले`}।`,
    te: (a) => `${a.name} నుండి ${inr(a.amount)} రావాలి. ${a.neverPaid ? "ఇంకా ఏమీ చెల్లించలేదు" : `చివరి చెల్లింపు ${a.days} రోజుల క్రితం`}.`,
  },
  many_disputes: {
    en: (a) => `${a.name} has disputed ${a.n} of your entries. Check the reasons below.`,
    hi: (a) => `${a.name} ने आपकी ${a.n} एंट्री पर आपत्ति की है। नीचे कारण देखिए।`,
    te: (a) => `${a.name} మీ ${a.n} ఎంట్రీలను వివాదం చేశారు. కారణాలు క్రింద చూడండి.`,
  },
  slow: {
    en: (a) => `${a.name} usually takes about ${Math.round(a.hours / 24)} days to answer.`,
    hi: (a) => `${a.name} को जवाब देने में आमतौर पर ${Math.round(a.hours / 24)} दिन लगते हैं।`,
    te: (a) => `${a.name} సాధారణంగా స్పందించడానికి ${Math.round(a.hours / 24)} రోజులు తీసుకుంటారు.`,
  },
  low_rate: {
    en: (a) => `${a.name} paid you about ${inr(a.avg)} a day on ${a.n} ${a.n === 1 ? "day" : "days"}, below your usual ${inr(a.usual)}. That is ${inr(a.amount)} less in total.`,
    hi: (a) => `${a.name} ने ${a.n} दिन लगभग ${inr(a.avg)} रोज़ दिए, आपकी सामान्य ${inr(a.usual)} से कम। कुल ${inr(a.amount)} कम।`,
    te: (a) => `${a.name} ${a.n} రోజులు సుమారు ${inr(a.avg)} చొప్పున ఇచ్చారు, మీ సాధారణ ${inr(a.usual)} కంటే తక్కువ. మొత్తం ${inr(a.amount)} తక్కువ.`,
  },
  rate_drop: {
    en: (a) => `${a.name}'s daily rate fell from ${inr(a.was)} to ${inr(a.now)}. Ask why.`,
    hi: (a) => `${a.name} की दिहाड़ी ${inr(a.was)} से घटकर ${inr(a.now)} हो गई। कारण पूछिए।`,
    te: (a) => `${a.name} రోజు కూలీ ${inr(a.was)} నుండి ${inr(a.now)} కి తగ్గింది. కారణం అడగండి.`,
  },
  c_stale: {
    en: (a) => `${a.n} ${a.n === 1 ? "entry is" : "entries are"} waiting for your answer, the oldest ${a.days} days. Workers cannot be paid fairly until you reply.`,
    hi: (a) => `${a.n} एंट्री आपके जवाब का इंतज़ार कर रही हैं, सबसे पुरानी ${a.days} दिन से। जवाब दिए बिना हिसाब पक्का नहीं होगा।`,
    te: (a) => `${a.n} ఎంట్రీలు మీ స్పందన కోసం వేచి ఉన్నాయి, పాతది ${a.days} రోజులుగా. మీరు స్పందించే వరకు లెక్క తేలదు.`,
  },
  c_owe: {
    en: (a) => `You owe ${a.name} ${inr(a.amount)}. ${a.neverPaid ? "Nothing paid yet" : `Last payment ${a.days} days ago`}.`,
    hi: (a) => `आपको ${a.name} को ${inr(a.amount)} देने हैं। ${a.neverPaid ? "अभी तक कुछ नहीं दिया" : `आख़िरी भुगतान ${a.days} दिन पहले`}।`,
    te: (a) => `మీరు ${a.name} కి ${inr(a.amount)} ఇవ్వాలి. ${a.neverPaid ? "ఇంకా ఏమీ ఇవ్వలేదు" : `చివరి చెల్లింపు ${a.days} రోజుల క్రితం`}.`,
  },
  no_recent_entry: {
    en: (a) => `You have not recorded any work for ${a.days} days. Did you work? Add it while you remember.`,
    hi: (a) => `${a.days} दिन से कोई काम दर्ज नहीं हुआ। काम किया था? याद रहते जोड़ लीजिए।`,
    te: (a) => `${a.days} రోజులుగా ఏ పని నమోదు కాలేదు. పని చేశారా? గుర్తుండగానే జోడించండి.`,
  },
};

export const alertText = (a, lang) => ALERT_TEXT[a.code]?.[lang]?.(a) ?? "";

/** One short summary for reading aloud or sharing on WhatsApp. */
export function summaryText(i, name, lang) {
  const first = i.alerts.find((a) => a.severity !== "info");
  const alert = first ? ` ${alertText(first, lang)}` : "";
  const t = i.thisWeek;
  if (lang === "hi") return `${name}, इस हफ़्ते ${t.days} दिन काम, ${inr(t.earned)} कमाई। कुल ${inr(i.owedTotal)} ठेकेदारों से बाकी है।${alert}`;
  if (lang === "te") return `${name}, ఈ వారం ${t.days} రోజులు పని, ${inr(t.earned)} సంపాదన. మొత్తం ${inr(i.owedTotal)} కాంట్రాక్టర్ల నుండి రావాలి.${alert}`;
  return `${name}: this week ${t.days} ${t.days === 1 ? "day" : "days"} of work, ${inr(t.earned)} earned. ${inr(i.owedTotal)} is owed to you in total.${alert}`;
}
