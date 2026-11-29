import test from "node:test";
import assert from "node:assert/strict";
import { understand, answerConfirm } from "../lib/dialog.js";
import { parseUtterance, mergeDraft, applyCorrection } from "../lib/parser.js";
import { balanceMessage } from "../lib/messages.js";
import { openMemoryDb } from "../lib/db.js";
import { listContractors, summarise } from "../lib/ledger.js";

const contractors = listContractors(openMemoryDb());
const today = "2026-11-29";
const base = { contractors, today };

// ---------- the sentences from the pitch ----------

test("flow A: the headline sentence extracts contractor, hours, wage and date", () => {
  const out = understand({ ...base, text: "Aaj Raju contractor ke liye 8 ghante kaam kiya. Meri mazdoori 800 rupaye hai." });
  assert.equal(out.state, "confirm");
  const p = out.parsed;
  assert.equal(p.intent, "work");
  assert.equal(p.contractorName, "Raju");
  assert.equal(p.hours, 8);
  assert.equal(p.days, 1);
  assert.equal(p.rate, 800);
  assert.equal(p.amount, 800);
  assert.equal(p.date, "2026-11-29");
  assert.match(out.reply.en, /Raju/);
  assert.match(out.reply.hi, /राजू|Raju/);
});

test("'ke liye' (for) is not read as 'liye' (took money)", () => {
  const p = parseUtterance("aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai", { contractors, today: new Date(2026, 10, 29) });
  assert.equal(p.intent, "work");
});

test("flow B: payment with a contractor and 'kal' (yesterday)", () => {
  const out = understand({ ...base, text: "Raju ne mujhe kal 2000 rupaye diye." });
  assert.equal(out.state, "confirm");
  assert.equal(out.parsed.intent, "payment");
  assert.equal(out.parsed.amount, 2000);
  assert.equal(out.parsed.contractorName, "Raju");
  assert.equal(out.parsed.date, "2026-11-28");
  assert.match(out.reply.en, /yesterday/i);
});

test("flow C: balance question names the contractor", () => {
  const out = understand({ ...base, text: "Raju ne mujhe kitne paise dene baaki hain?" });
  assert.equal(out.state, "balance");
  assert.equal(out.parsed.contractorId, contractors.find((c) => c.name === "Raju").id);
});

test("a Hinglish variant and a Devanagari one", () => {
  const a = understand({ ...base, text: "kal Suresh ke liye poora din kaam kiya, mazdoori 700 rupaye" });
  assert.equal(a.state, "confirm");
  assert.equal(a.parsed.contractorName, "Suresh");
  assert.equal(a.parsed.date, "2026-11-28");
  const b = understand({ ...base, text: "आज राजू के लिए 8 घंटे काम किया, मज़दूरी 800 रुपये है" });
  assert.equal(b.state, "confirm");
  assert.equal(b.parsed.contractorName, "Raju");
  assert.equal(b.parsed.rate, 800);
});

test("Telugu: contractor name with a Telugu suffix is still found", () => {
  const out = understand({ ...base, text: "ఈ రోజు రాజుకు 8 గంటలు పని చేశాను, కూలీ 800 రూపాయలు" });
  assert.equal(out.parsed.contractorName, "Raju");
  assert.equal(out.state, "confirm");
});

// ---------- one question at a time, nothing invented ----------

test("missing contractor: asks one question, then keeps the earlier values", () => {
  const first = understand({ ...base, text: "aaj 8 ghante kaam kiya, mazdoori 800 rupaye hai" });
  assert.equal(first.state, "ask");
  assert.deepEqual(first.parsed.missing, ["contractor"]);
  assert.match(first.reply.en, /contractor's name/i);

  const second = understand({ ...base, text: "Suresh", draft: first.parsed });
  assert.equal(second.state, "confirm");
  assert.equal(second.parsed.contractorName, "Suresh");
  assert.equal(second.parsed.rate, 800);
  assert.equal(second.parsed.hours, 8);
});

test("the wage is never guessed: a missing wage is asked for", () => {
  const first = understand({ ...base, text: "aaj Raju ke liye 8 ghante kaam kiya" });
  assert.equal(first.state, "ask");
  assert.deepEqual(first.parsed.missing, ["rate"]);
  const second = understand({ ...base, text: "saat sau rupaye", draft: first.parsed });
  assert.equal(second.state, "confirm");
  assert.equal(second.parsed.rate, 700);
  assert.equal(second.parsed.amount, 700);
});

test("a payment with no amount asks for the amount", () => {
  const first = understand({ ...base, text: "Raju ne paise diye" });
  assert.equal(first.state, "ask");
  assert.deepEqual(first.parsed.missing, ["amount"]);
  assert.equal(understand({ ...base, text: "paanch sau", draft: first.parsed }).parsed.amount, 500);
});

test("two missing values are asked one at a time", () => {
  const first = understand({ ...base, text: "aaj kaam kiya" });
  assert.deepEqual(first.parsed.missing, ["contractor", "rate"]);
  const second = understand({ ...base, text: "Raju", draft: first.parsed });
  assert.equal(second.state, "ask");
  assert.deepEqual(second.parsed.missing, ["rate"]);
});

test("the home buttons give a hint: just the name works after 'Check Balance'", () => {
  const out = understand({ ...base, text: "Suresh", hint: "balance" });
  assert.equal(out.state, "balance");
  assert.equal(out.parsed.contractorName, "Suresh");
  assert.equal(understand({ ...base, text: "sabka", hint: "balance" }).state, "balance");
});

// ---------- uncertain numbers (800 vs 1800) ----------

test("when the recogniser's other guess reads the wage differently, only that number is asked", () => {
  const out = understand({
    ...base,
    text: "aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai",
    alternatives: ["aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai", "aaj Raju ke liye 8 ghante kaam kiya, mazdoori 1800 rupaye hai"],
  });
  assert.equal(out.state, "ask");
  assert.deepEqual(out.parsed.ambiguity.values, [800, 1800]);
  assert.match(out.reply.en, /800 rupees or 1,800 rupees/);

  const answered = understand({ ...base, text: "1800", draft: out.parsed });
  assert.equal(answered.state, "confirm");
  assert.equal(answered.parsed.rate, 1800);
  assert.equal(answered.parsed.amount, 1800);
  assert.equal(answered.parsed.ambiguity, undefined);
});

test("alternatives that agree on the numbers do not trigger a question", () => {
  const same = "aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai";
  assert.equal(understand({ ...base, text: same, alternatives: [same, same.replace("aaj", "aj")] }).state, "confirm");
});

// ---------- confirm step: yes, no, or a correction ----------

const pending = () => understand({ ...base, text: "aaj Raju ke liye 8 ghante kaam kiya, mazdoori 800 rupaye hai" }).parsed;

test("'haan' saves; nothing else does", () => {
  assert.equal(answerConfirm({ ...base, text: "haan", parsed: pending() }).answer, "yes");
  assert.equal(answerConfirm({ ...base, text: "हाँ सही है", parsed: pending() }).answer, "yes");
  assert.equal(answerConfirm({ ...base, text: "shayad", parsed: pending() }).answer, null);
});

test("'nahi' alone cancels", () => {
  assert.equal(answerConfirm({ ...base, text: "nahi", parsed: pending() }).answer, "no");
});

test("'nahi, 900 rupaye' changes the wage and reads it back again", () => {
  const out = answerConfirm({ ...base, text: "nahi, 900 rupaye", parsed: pending() });
  assert.equal(out.answer, "corrected");
  assert.equal(out.parsed.rate, 900);
  assert.equal(out.parsed.amount, 900);
  assert.match(out.reply.en, /900/);
});

test("a correction can change the contractor, and a payment amount", () => {
  assert.equal(answerConfirm({ ...base, text: "nahi, Suresh", parsed: pending() }).parsed.contractorName, "Suresh");
  const pay = understand({ ...base, text: "Raju ne mujhe 2000 rupaye diye" }).parsed;
  assert.equal(answerConfirm({ ...base, text: "nahi 3000", parsed: pay }).parsed.amount, 3000);
});

test("correcting the hours changes the day fraction but not the daily wage", () => {
  const p = applyCorrection(pending(), "nahi, 4 ghante", { contractors });
  assert.equal(p.hours, 4);
  assert.equal(p.days, 0.5);
  assert.equal(p.rate, 800);
  assert.equal(p.amount, 400);
});

test("mergeDraft leaves the draft alone when the answer has nothing useful", () => {
  const draft = parseUtterance("aaj kaam kiya", { contractors, today: new Date(2026, 10, 29) });
  const merged = mergeDraft(draft, "umm", { contractors });
  assert.deepEqual(merged.missing, ["contractor", "rate"]);
});

// ---------- spoken balances ----------

test("balance message for one contractor: confirmed only, pending said separately", () => {
  const db = openMemoryDb();
  const s = summarise(db, 1);
  const raju = contractors.find((c) => c.name === "Raju").id;
  const m = balanceMessage(s, raju);
  assert.match(m.en, /Raju owes you ₹2,600/);
  assert.match(m.en, /not counted/);
  assert.match(m.hi, /2,600/);
  assert.match(m.te, /2,600/);
});

test("balance message with no contractor named covers each contractor", () => {
  const db = openMemoryDb();
  const m = balanceMessage(summarise(db, 1));
  assert.match(m.en, /Raju owes you/);
  assert.match(m.en, /Suresh owes you/);
});
