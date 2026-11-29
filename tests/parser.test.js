import test from "node:test";
import assert from "node:assert/strict";
import { parseUtterance, parseYesNo, extractNumbers, tokenize } from "../lib/parser.js";

const today = new Date(2026, 10, 28); // 28 Nov 2026
const opts = { defaultRate: 700, today };

test("numbers: spoken Hindi compounds", () => {
  const v = (s) => extractNumbers(tokenize(s)).map((n) => n.value);
  assert.deepEqual(v("paanch sau"), [500]);
  assert.deepEqual(v("do hazaar paanch sau"), [2500]);
  assert.deepEqual(v("सात सौ"), [700]);
  assert.deepEqual(v("एक हज़ार"), [1000]);
  assert.deepEqual(v("dedh sau"), [150]);
  assert.deepEqual(v("1,500 rupaye"), [1500]);
  assert.deepEqual(v("७०० रुपये"), [700]);
});

test("work: full day in Hinglish uses default rate", () => {
  const p = parseUtterance("aaj poora din kaam kiya", opts);
  assert.equal(p.intent, "work");
  assert.equal(p.days, 1);
  assert.equal(p.amount, 700);
  assert.equal(p.date, "2026-11-28");
  assert.deepEqual(p.missing, []);
});

test("work: Devanagari from speech recognition", () => {
  const p = parseUtterance("आज पूरा दिन काम किया", opts);
  assert.equal(p.intent, "work");
  assert.equal(p.days, 1);
});

test("work: yesterday, half day", () => {
  const p = parseUtterance("kal aadha din kaam kiya", opts);
  assert.equal(p.intent, "work");
  assert.equal(p.days, 0.5);
  assert.equal(p.amount, 350);
  assert.equal(p.date, "2026-11-27");
});

test("work: explicit days and rate", () => {
  const p = parseUtterance("teen din kaam kiya, saat sau rupaye din ka", opts);
  assert.equal(p.days, 3);
  assert.equal(p.rate, 700);
  assert.equal(p.amount, 2100);
});

test("work: hours become fraction of a day", () => {
  const p = parseUtterance("aaj 4 ghante kaam kiya", opts);
  assert.equal(p.days, 0.5);
});

test("work: day-before-yesterday", () => {
  assert.equal(parseUtterance("parso kaam kiya", opts).date, "2026-11-26");
});

test("work: missing rate asks for it", () => {
  const p = parseUtterance("aaj poora din kaam kiya", { today });
  assert.equal(p.intent, "work");
  assert.deepEqual(p.missing, ["rate"]);
});

test("payment: money received", () => {
  const p = parseUtterance("paanch sau rupaye mile", opts);
  assert.equal(p.intent, "payment");
  assert.equal(p.amount, 500);
  assert.equal(p.isAdvance, false);
});

test("payment: advance in Devanagari", () => {
  const p = parseUtterance("एक हज़ार रुपये एडवांस लिया", opts);
  assert.equal(p.intent, "payment");
  assert.equal(p.amount, 1000);
  assert.equal(p.isAdvance, true);
});

test("payment: digits, no amount asks again", () => {
  assert.equal(parseUtterance("₹300 mile", opts).amount, 300);
  assert.deepEqual(parseUtterance("paise mile", opts).missing, ["amount"]);
});

test("balance queries", () => {
  assert.equal(parseUtterance("mera hisaab batao", opts).intent, "balance");
  assert.equal(parseUtterance("कितना बाकी है", opts).intent, "balance");
  assert.equal(parseUtterance("what is my balance", opts).intent, "balance");
});

test("unknown and empty input are safe", () => {
  assert.equal(parseUtterance("", opts).intent, "unknown");
  const p = parseUtterance("mausam accha hai", opts);
  assert.equal(p.intent, "unknown");
  assert.ok(p.missing.length > 0);
});

test("yes / no detection", () => {
  assert.equal(parseUtterance("x").intent, "unknown");
  assert.equal(parseYesNo("haan sahi hai"), "yes");
  assert.equal(parseYesNo("हाँ"), "yes");
  assert.equal(parseYesNo("nahi galat hai"), "no");
  assert.equal(parseYesNo("शायद"), null);
});

test("telugu: numbers in script and Roman", () => {
  const v = (s) => extractNumbers(tokenize(s)).map((n) => n.value);
  assert.deepEqual(v("ఐదు వందలు"), [500]);
  assert.deepEqual(v("ఏడు వందలు"), [700]);
  assert.deepEqual(v("రెండు వేలు ఐదు వందలు"), [2500]);
  assert.deepEqual(v("నూట యాభై"), [150]);
  assert.deepEqual(v("ఇరవై ఐదు"), [25]);
  assert.deepEqual(v("aidu vandalu"), [500]);
});

test("telugu: work entries", () => {
  const full = parseUtterance("ఈ రోజు పూర్తి రోజు పని చేశాను", opts);
  assert.equal(full.intent, "work");
  assert.equal(full.days, 1);
  assert.equal(full.amount, 700);
  const half = parseUtterance("నిన్న అర రోజు పని చేశాను", opts);
  assert.equal(half.days, 0.5);
  assert.equal(half.date, "2026-11-27");
  const three = parseUtterance("మూడు రోజులు పని చేశాను, ఏడు వందల రూపాయలు కూలీ", opts);
  assert.equal(three.days, 3);
  assert.equal(three.amount, 2100);
  assert.equal(parseUtterance("ee roju full day pani chesanu", opts).intent, "work");
});

test("telugu: payment and balance", () => {
  const pay = parseUtterance("ఐదు వందల రూపాయలు వచ్చాయి", opts);
  assert.equal(pay.intent, "payment");
  assert.equal(pay.amount, 500);
  const adv = parseUtterance("వెయ్యి రూపాయలు అడ్వాన్స్ తీసుకున్నాను", opts);
  assert.equal(adv.amount, 1000);
  assert.equal(adv.isAdvance, true);
  assert.equal(parseUtterance("నా లెక్క చెప్పు", opts).intent, "balance");
  assert.equal(parseUtterance("500 rupayalu vachayi", opts).amount, 500);
});

test("telugu: yes / no", () => {
  assert.equal(parseYesNo("అవును"), "yes");
  assert.equal(parseYesNo("సరే"), "yes");
  assert.equal(parseYesNo("కాదు"), "no");
  assert.equal(parseYesNo("వద్దు"), "no");
});

test("english: phrases work too", () => {
  assert.equal(parseUtterance("worked full day today", opts).days, 1);
  assert.equal(parseUtterance("received 500 rupees", opts).amount, 500);
  assert.equal(parseUtterance("what is my balance", opts).intent, "balance");
});
