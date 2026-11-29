// Rule-based parser for Hindi / Hinglish / English wage-ledger utterances.
// No network, no API keys. Works on both Devanagari (what browser speech
// recognition returns for hi-IN) and Roman script (what people type).

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

const NUMBER_WORDS = {
  // 0-10
  शून्य: 0, zero: 0,
  ek: 1, एक: 1, one: 1,
  do: 2, दो: 2, two: 2,
  teen: 3, tin: 3, तीन: 3, three: 3,
  char: 4, chaar: 4, चार: 4, four: 4,
  paanch: 5, panch: 5, पांच: 5, पाँच: 5, five: 5,
  chhe: 6, chhah: 6, cheh: 6, छह: 6, छः: 6, छै: 6, six: 6,
  saat: 7, सात: 7, seven: 7,
  aath: 8, आठ: 8, eight: 8,
  nau: 9, नौ: 9, nine: 9,
  das: 10, दस: 10, ten: 10,
  // teens and tens
  gyarah: 11, ग्यारह: 11, barah: 12, बारह: 12, terah: 13, तेरह: 13,
  chaudah: 14, चौदह: 14, pandrah: 15, पंद्रह: 15, solah: 16, सोलह: 16,
  satrah: 17, सत्रह: 17, atharah: 18, अठारह: 18, unnis: 19, उन्नीस: 19,
  bees: 20, बीस: 20, twenty: 20,
  pachchis: 25, pachchees: 25, pacchis: 25, पच्चीस: 25,
  tees: 30, तीस: 30, thirty: 30,
  chalis: 40, chaalis: 40, चालीस: 40,
  pachas: 50, pachaas: 50, पचास: 50, fifty: 50,
  saath: 60, साठ: 60,
  sattar: 70, सत्तर: 70,
  assi: 80, अस्सी: 80,
  nabbe: 90, नब्बे: 90,
  // Telugu (script + Roman)
  ఒకటి: 1, ఒక: 1, ఒక్క: 1, okati: 1, oka: 1,
  రెండు: 2, rendu: 2,
  మూడు: 3, moodu: 3,
  నాలుగు: 4, nalugu: 4,
  ఐదు: 5, aidu: 5,
  ఆరు: 6, aaru: 6,
  ఏడు: 7, edu: 7,
  ఎనిమిది: 8, enimidi: 8,
  తొమ్మిది: 9, tommidi: 9,
  పది: 10, padi: 10,
  పదకొండు: 11, పన్నెండు: 12, పదిహేను: 15,
  ఇరవై: 20, iravai: 20,
  ముప్పై: 30, muppai: 30,
  నలభై: 40, nalabhai: 40,
  యాభై: 50, yabhai: 50,
  అరవై: 60, aravai: 60,
  డెబ్బై: 70, debbai: 70,
  ఎనభై: 80, enabhai: 80,
  తొంభై: 90, tombhai: 90,
};

const MULTIPLIERS = {
  sau: 100, सौ: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, हज़ार: 1000, हजार: 1000, thousand: 1000,
  // Telugu: వంద / వందలు / వందల (hundred), నూట (hundred, as in "నూట యాభై" = 150), వెయ్యి / వేలు (thousand)
  వంద: 100, వందలు: 100, వందల: 100, నూట: 100, vanda: 100, vandalu: 100,
  వెయ్యి: 1000, వేలు: 1000, veyyi: 1000, velu: 1000,
};

// Compound words that are single tokens.
const SPECIAL_NUMBERS = {
  dedh: 1.5, डेढ़: 1.5, डेढ: 1.5,
  dhai: 2.5, ढाई: 2.5,
  aadha: 0.5, adha: 0.5, आधा: 0.5, half: 0.5,
  అర: 0.5, ara: 0.5, అరరోజు: 0.5, ఒకటిన్నర: 1.5, okatinnara: 1.5,
  "dedh sau": 150,
};

const DAY_WORDS = new Set(["din", "दिन", "day", "days", "dino", "दिनों", "dihadi", "दिहाड़ी", "రోజు", "రోజులు", "రోజుల", "roju", "rojulu"]);
const HOUR_WORDS = new Set(["ghante", "ghanta", "घंटे", "घंटा", "hour", "hours", "hrs", "hr", "గంట", "గంటలు", "ganta", "gantalu"]);
const MONEY_WORDS = new Set([
  "rupaye", "rupay", "rupaiye", "rupees", "rupee", "rs", "rs.", "₹", "रुपये", "रुपए", "रुपया", "रू", "paise", "पैसे",
  "రూపాయలు", "రూపాయి", "రూపాయల", "రూ", "rupayalu", "rupayi", "రూపాయిలు",
]);
const RATE_WORDS = new Set(["rate", "रेट", "dihadi", "दिहाड़ी", "mazdoori", "मजदूरी", "daily", "రేటు", "కూలీ", "కూలి", "దినసరి", "kuli", "rettu"]);

const BALANCE_WORDS = ["hisaab", "hisab", "हिसाब", "balance", "baaki", "baki", "बाकी", "bakaya", "बकाया", "kitne", "कितने", "kitna", "कितना", "total", "बैलेंस", "बैलेन्स",
  "లెక్క", "లెక్కలు", "బాకీ", "మిగిలింది", "బ్యాలెన్స్", "ఎంత", "lekka", "baaki", "migilindi", "entha"];
const PAYMENT_WORDS = ["mile", "mila", "mili", "मिले", "मिला", "मिली", "liye", "liya", "लिए", "लिया", "received", "advance", "एडवांस", "paid", "payment", "पेमेंट", "diye", "दिए", "दिया", "diya", "receive",
  "అందాయి", "అందింది", "వచ్చాయి", "వచ్చింది", "తీసుకున్నాను", "తీసుకున్న", "ఇచ్చారు", "అడ్వాన్స్", "చెల్లింపు",
  "andayi", "andindi", "vachayi", "vachindi", "theesukunna", "teesukunna", "ichharu"];
const ADVANCE_WORDS = ["advance", "एडवांस", "udhaar", "उधार", "udhar", "అడ్వాన్స్", "అప్పు"];
const WORK_WORDS = ["kaam", "काम", "shift", "hazri", "हाज़िरी", "हाजिरी", "aaya", "aayi", "आया", "आयी", "आई", "gaya", "worked", "work", "attendance", "dihadi", "दिहाड़ी", "ghante", "घंटे", "din", "दिन", "kiya", "किया", "ki", "की",
  "పని", "చేశాను", "చేసాను", "పనిచేశాను", "వచ్చాను", "హాజరు", "pani", "chesanu", "chesaanu", "vacchanu", "vachanu"];
const FULL_DAY_WORDS = ["pura", "poora", "पूरा", "पुरा", "full", "puri", "पूरी", "పూర్తి", "మొత్తం", "ఫుల్", "purti", "fullday"];
const HALF_WORDS = ["aadha", "adha", "आधा", "half", "అర", "ara"];
const YES_WORDS = ["haan", "han", "ha", "haa", "हाँ", "हां", "हा", "sahi", "सही", "yes", "ok", "okay", "theek", "thik", "ठीक", "ji", "जी", "correct", "सच", "haanji", "hanji", "हांजी", "हाँजी", "हान", "हाना", "yeah", "yep", "sure", "बिल्कुल", "bilkul",
  "అవును", "ఔను", "అవునండి", "సరే", "సరి", "సరైనది", "సరైనదే", "ఓకే", "avunu", "aunu", "sare", "sari"];
const NO_WORDS = ["nahi", "nahin", "नहीं", "नही", "galat", "गलत", "no", "cancel", "ruko", "रुको", "mat",
  "కాదు", "వద్దు", "లేదు", "తప్పు", "కాదండి", "kaadu", "kadu", "vaddu", "ledu", "tappu"];

export function normalise(text) {
  let t = String(text || "").toLowerCase().normalize("NFC");
  t = t.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  t = t.replace(/₹/g, " ₹ ");
  t = t.replace(/(\d),(\d{3})/g, "$1$2"); // 1,500 -> 1500
  return t;
}

export function tokenize(text) {
  return normalise(text).match(/[\p{L}\p{M}\p{N}₹.]+/gu)?.map((t) => t.replace(/^\.+|\.+$/g, "")).filter(Boolean) ?? [];
}

// Find every number in the token list: [{ value, start, end }] (end exclusive).
export function extractNumbers(tokens) {
  const found = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const asDigit = /^\d+(\.\d+)?$/.test(tok) ? parseFloat(tok) : null;
    if (asDigit !== null) {
      // "5 sau" / "2 hazaar"
      let value = asDigit;
      let end = i + 1;
      while (end < tokens.length && MULTIPLIERS[tokens[end]] !== undefined) {
        value *= MULTIPLIERS[tokens[end]];
        end++;
      }
      found.push({ value, start: i, end });
      i = end;
      continue;
    }
    if (tok in SPECIAL_NUMBERS || tok in NUMBER_WORDS || tok in MULTIPLIERS) {
      // dedh sau / dhai sau
      if ((tok === "dedh" || tok === "डेढ़" || tok === "डेढ" || tok === "dhai" || tok === "ढाई") && MULTIPLIERS[tokens[i + 1]] === 100) {
        found.push({ value: SPECIAL_NUMBERS[tok] * 100, start: i, end: i + 2 });
        i += 2;
        continue;
      }
      if (tok in SPECIAL_NUMBERS) {
        found.push({ value: SPECIAL_NUMBERS[tok], start: i, end: i + 1 });
        i++;
        continue;
      }
      // Compose spoken numbers: "do hazaar paanch sau pachas".
      let total = 0;
      let current = 0;
      let end = i;
      let any = false;
      while (end < tokens.length) {
        const w = tokens[end];
        if (w in NUMBER_WORDS) {
          current += NUMBER_WORDS[w];
          any = true;
        } else if (w in MULTIPLIERS) {
          const m = MULTIPLIERS[w];
          if (m === 100) current = (current || 1) * 100;
          else {
            total += (current || 1) * m;
            current = 0;
          }
          any = true;
        } else break;
        end++;
      }
      if (any) {
        found.push({ value: total + current, start: i, end });
        i = end;
        continue;
      }
    }
    i++;
  }
  return found;
}

function hasAny(tokens, words) {
  return words.some((w) => tokens.includes(w));
}

function offsetDate(base, delta) {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseYesNo(text) {
  const tokens = tokenize(text);
  const no = hasAny(tokens, NO_WORDS);
  const yes = hasAny(tokens, YES_WORDS);
  if (no && !yes) return "no";
  if (yes && !no) return "yes";
  return null;
}

export function dateFromString(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
}

// "Raju ke liye" means "for Raju". It must not be read as "liye" = "took (money)".
const FOR_WORDS = ["ke", "के", "kay"];
const LIYE = ["liye", "लिये", "लिए"];
function cleanTokens(tokens) {
  return tokens.filter((t, i) => !(LIYE.includes(t) && FOR_WORDS.includes(tokens[i - 1])));
}

export function hoursToDays(hours) {
  return Math.min(1, Math.round((hours / 8) * 2) / 2) || 0.5;
}

/** Find which known contractor was named. Telugu/Hindi suffixes ("రాజుకు", "राजू को") are tolerated. */
export function findContractor(tokens, contractors = []) {
  for (const c of contractors) {
    const aliases = (c.aliases?.length ? c.aliases : [c.name]).map((a) => a.toLowerCase().normalize("NFC"));
    const hit = tokens.some((t) => aliases.some((a) => t === a || (a.length >= 3 && t.startsWith(a) && t.length - a.length <= 3)));
    if (hit) return c;
  }
  return null;
}

function setContractor(result, c) {
  if (c) {
    result.contractorId = c.id;
    result.contractorName = c.name;
  }
}

/**
 * Parse one spoken or typed utterance. Nothing is invented: a value that was not said is reported in `missing`.
 * @param {string} text
 * @param {{ contractors?: {id:number,name:string,aliases?:string[]}[], hint?: 'work'|'payment'|'balance',
 *           defaultRate?: number, today?: Date }} [opts]
 */
export function parseUtterance(text, opts = {}) {
  const today = opts.today ?? new Date();
  const tokens = cleanTokens(tokenize(text));
  const missing = [];
  const notes = [];
  const result = { intent: "unknown", date: offsetDate(today, 0), missing, notes };

  if (tokens.length === 0) {
    missing.push("speech");
    return result;
  }

  // Date words.
  if (hasAny(tokens, ["kal", "कल", "yesterday", "నిన్న", "ninna"])) result.date = offsetDate(today, -1);
  else if (hasAny(tokens, ["parso", "parson", "परसों", "परसो", "మొన్న", "monna"])) result.date = offsetDate(today, -2);

  const contractor = findContractor(tokens, opts.contractors);
  const needContractor = (opts.contractors?.length ?? 0) > 0;

  const numbers = extractNumbers(tokens);
  let days = null;
  let hours = null;
  let money = null;
  const unassigned = [];

  for (const n of numbers) {
    const next = tokens[n.end];
    const prev = tokens[n.start - 1];
    if (next && DAY_WORDS.has(next) && days === null) days = n.value;
    else if (next && HOUR_WORDS.has(next) && hours === null) hours = n.value;
    else if ((next && MONEY_WORDS.has(next)) || (prev && (MONEY_WORDS.has(prev) || RATE_WORDS.has(prev))) || (next && RATE_WORDS.has(next))) {
      if (money === null) money = n.value;
    } else unassigned.push(n);
  }

  // The three home buttons tell us what the worker is about to say.
  const hint = opts.hint;
  const isBalance = hasAny(tokens, BALANCE_WORDS) || (hint === "balance" && !hasAny(tokens, PAYMENT_WORDS));
  const isPayment = hasAny(tokens, PAYMENT_WORDS) || (hint === "payment" && !hasAny(tokens, BALANCE_WORDS));
  const isWork = hasAny(tokens, WORK_WORDS) || hint === "work";

  // "kitne paise mile" is a payment; "kitna baaki hai" is a balance query.
  if (isBalance && !(isPayment && (money !== null || unassigned.length > 0))) {
    result.intent = "balance";
    setContractor(result, contractor);
    return result;
  }
  if (isPayment && !(isWork && (days !== null || hours !== null) && money === null && unassigned.length === 0)) {
    result.intent = "payment";
    result.isAdvance = hasAny(tokens, ADVANCE_WORDS);
    setContractor(result, contractor);
    if (needContractor && !contractor) missing.push("contractor");
    if (money === null && unassigned.length > 0) money = unassigned.shift().value;
    if (money === null) missing.push("amount");
    else result.amount = Math.round(money);
    return result;
  }
  if (isWork || days !== null || hours !== null) {
    result.intent = "work";
    setContractor(result, contractor);
    if (needContractor && !contractor) missing.push("contractor");
    // Days: explicit count, fractions, "pura din", or hours / 8.
    if (hours !== null) result.hours = hours;
    if (days === null && hours !== null) {
      days = hoursToDays(hours);
      notes.push(`${hours} hours counted as ${days} day`);
    }
    if (days === null) {
      const frac = tokens.find((t) => HALF_WORDS.includes(t));
      if (frac) days = 0.5;
      else if (hasAny(tokens, FULL_DAY_WORDS)) days = 1;
    }
    if (days === null && unassigned.length > 0) {
      const small = unassigned.find((n) => n.value > 0 && n.value <= 31);
      if (small) {
        days = small.value;
        unassigned.splice(unassigned.indexOf(small), 1);
      }
    }
    if (days === null) {
      days = 1;
      notes.push("assumed 1 day");
    }
    if (money === null && unassigned.length > 0) {
      const big = unassigned.find((n) => n.value >= 100);
      if (big) money = big.value;
    }
    result.days = days;
    const rate = money !== null ? Math.round(money) : opts.defaultRate;
    if (rate === undefined || rate === null) missing.push("rate");
    else {
      result.rate = rate;
      result.amount = Math.round(rate * days);
    }
    return result;
  }

  missing.push("intent");
  return result;
}

/**
 * Fill in what a follow-up question asked for ("Contractor ka naam kya hai?", "Mazdoori kitni hai?",
 * "800 ya 1800?"). The first number fills the open question; earlier values are kept.
 */
export function mergeDraft(draft, text, opts = {}) {
  const tokens = cleanTokens(tokenize(text));
  const next = { ...draft, missing: [...(draft.missing ?? [])], notes: [...(draft.notes ?? [])] };

  setContractor(next, findContractor(tokens, opts.contractors));

  const numbers = extractNumbers(tokens);
  if (numbers.length > 0) {
    const wanted = draft.ambiguity?.values;
    const hit = wanted ? numbers.find((n) => wanted.includes(n.value)) : null;
    const value = Math.round((hit ?? numbers[0]).value);
    const field = draft.ambiguity?.field ?? (next.missing.includes("rate") ? "rate" : next.missing.includes("amount") ? "amount" : null);
    if (field === "rate") {
      next.rate = value;
      next.amount = Math.round(value * (next.days ?? 1));
    } else if (field === "amount") {
      next.amount = value;
    }
    if (field) delete next.ambiguity;
  }

  next.missing = next.missing.filter(
    (m) => !((m === "contractor" && next.contractorId) || (m === "rate" && next.rate !== undefined) || (m === "amount" && next.amount !== undefined))
  );
  return next;
}

/** "Nahi, 900 rupaye" or "nahi, Suresh": change the thing that was said wrong, then read it back again. */
export function applyCorrection(parsed, text, opts = {}) {
  const tokens = cleanTokens(tokenize(text));
  const numbers = extractNumbers(tokens);
  const next = { ...parsed, missing: [...(parsed.missing ?? [])] };
  let changed = false;

  if (numbers.length > 0) {
    const n = numbers[0];
    const unit = tokens[n.end];
    if (parsed.intent === "work") {
      if (unit && DAY_WORDS.has(unit) && n.value <= 31) next.days = n.value;
      else if (unit && HOUR_WORDS.has(unit)) {
        next.hours = n.value;
        next.days = hoursToDays(n.value);
      } else next.rate = Math.round(n.value);
      next.amount = Math.round((next.rate ?? 0) * next.days);
      changed = true;
    } else if (parsed.intent === "payment") {
      next.amount = Math.round(n.value);
      changed = true;
    }
  }
  const c = findContractor(tokens, opts.contractors);
  if (c && c.id !== parsed.contractorId) {
    setContractor(next, c);
    changed = true;
  }
  if (hasAny(tokens, ["kal", "कल", "yesterday", "నిన్న", "ninna"])) {
    next.date = offsetDate(opts.today ?? new Date(), -1);
    changed = true;
  }
  return changed ? next : null;
}
