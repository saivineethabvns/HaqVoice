import test from "node:test";
import assert from "node:assert/strict";
import { openMemoryDb } from "../lib/db.js";
import { listEntries } from "../lib/ledger.js";
import { buildInsights, WEEKS } from "../lib/insights.js";

const RAMESH = 1, DANIEL = 3;
const insightsFor = (id) => buildInsights(listEntries(openMemoryDb(), { workerId: id }));

test("weekly series has a fixed number of weeks, oldest first, and excludes disputed work", () => {
  const i = insightsFor(RAMESH);
  assert.equal(i.weeks.length, WEEKS);
  assert.ok(i.weeks[0].start < i.weeks[WEEKS - 1].start);
  const total = i.weeks.reduce((s, w) => s + w.earned, 0);
  // 12 confirmed Raju days (9600) + 2 Suresh days (1400) + 1 pending Raju day (800); the disputed day is excluded
  assert.equal(total, 9600 + 1400 + 800);
});

test("per-contractor stats follow the ledger rules", () => {
  const raju = insightsFor(RAMESH).contractors.find((c) => c.name === "Raju");
  assert.equal(raju.balance, 2600);
  assert.equal(raju.paidPct, 73);
  assert.equal(raju.disputed, 1);
  assert.equal(raju.pending, 1);
});

test("alerts: unpaid balance is flagged for the seeded Suresh ledger", () => {
  const a = insightsFor(RAMESH).alerts.find((x) => x.code === "unpaid" && x.name === "Suresh");
  assert.ok(a);
  assert.equal(a.amount, 1400);
  assert.equal(a.neverPaid, true);
});

test("a worker with a clean, recent ledger has no high-severity alert", () => {
  const i = insightsFor(DANIEL);
  assert.equal(i.alerts.filter((x) => x.severity === "high").length, 0);
  assert.ok(i.last30.days > 0);
});

test("a worker with no entries gets empty insights, not an error", () => {
  const i = buildInsights([]);
  assert.equal(i.contractors.length, 0);
  assert.equal(i.alerts.length, 0);
  assert.equal(i.trendPct, null);
});

import { buildContractorInsights } from "../lib/insights.js";
import { detectNav } from "../lib/nav.js";

const iso = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toISOString().slice(0, 10); };
const w = (over) => ({ id: Math.random(), kind: "work", status: "confirmed", contractorId: 1, contractorName: "Raju", workerId: 1, workerName: "Ramesh", days: 1, amount: 700, date: iso(-1), isAdvance: false, createdAt: null, resolvedAt: null, ...over });

test("wage gap: days paid under the usual rate are flagged with the shortfall", () => {
  const rows = [w({ date: iso(-3), amount: 700 }), w({ date: iso(-2), amount: 500 }), w({ date: iso(-1), amount: 600 })];
  const a = buildInsights(rows, new Date(), { dailyRate: 700 }).alerts.find((x) => x.code === "low_rate");
  assert.ok(a);
  assert.equal(a.n, 2);
  assert.equal(a.amount, 300); // (700-500) + (700-600)
});

test("wage gap: no flag at or above the usual rate, or when the rate is unknown", () => {
  const rows = [w({ date: iso(-2), amount: 700 }), w({ date: iso(-1), amount: 800 })];
  assert.equal(buildInsights(rows, new Date(), { dailyRate: 700 }).alerts.some((x) => x.code === "low_rate"), false);
  assert.equal(buildInsights([w({ amount: 100 })]).alerts.some((x) => x.code === "low_rate"), false);
});

test("wage gap: a contractor whose recent rate fell is flagged", () => {
  const rows = [800, 800, 800, 800, 600, 600, 600].map((amount, i) => w({ date: iso(-10 + i), amount }));
  const a = buildInsights(rows).alerts.find((x) => x.code === "rate_drop");
  assert.deepEqual([a.was, a.now], [800, 600]);
});

test("contractor dashboard: owed per worker, stale pending and unpaid alerts", () => {
  const rows = [
    w({ date: iso(-20), amount: 800 }), w({ date: iso(-19), amount: 800 }),
    w({ kind: "payment", date: iso(-18), amount: 500, days: null }),
    w({ date: iso(-5), status: "pending", amount: 800 }),
  ];
  const c = buildContractorInsights(rows);
  assert.equal(c.workers[0].balance, 1100);
  assert.equal(c.totals.owed, 1100);
  assert.equal(c.totals.pendingCount, 1);
  assert.ok(c.alerts.some((a) => a.code === "c_stale" && a.days === 5));
  assert.ok(c.alerts.some((a) => a.code === "c_owe" && a.severity === "high"));
});

test("contractor dashboard with no entries is empty, not an error", () => {
  const c = buildContractorInsights([]);
  assert.equal(c.workers.length, 0);
  assert.equal(c.totals.avgResponseHours, null);
});

test("voice: 'how am I doing this week' opens insights; wage sentences are not hijacked", () => {
  assert.equal(detectNav("how am i doing").href, "/insights");
  assert.equal(detectNav("show my insights").href, "/insights");
  assert.equal(detectNav("इस हफ़्ते कैसा रहा").href, "/insights");
  assert.equal(detectNav("worked for Raju this week"), null);
  assert.equal(detectNav("record work for my week"), null);
});

test("voice: Hindi, Hinglish and Telugu ways of asking 'how am I doing'", () => {
  for (const q of ["मैं कैसे काम कर रहा हूँ", "main kaise kaam kar raha hoon", "मेरा काम कैसा चल रहा है", "मेरा हिसाब", "mera hisab", "इस हफ्ते कैसा रहा", "నేను ఎలా పని చేస్తున్నాను", "నా లెక్క ఎలా ఉంది", "how is it going this week"]) {
    assert.equal(detectNav(q)?.href, "/insights", q);
  }
});

test("voice: work statements with 'kaam' are still not navigation", () => {
  for (const q of ["main kaam kar raha hoon", "आज राजू के लिए काम किया", "kaam kiya Raju ke liye", "నేను పని చేశాను"]) {
    assert.equal(detectNav(q), null, q);
  }
});

import { isQuestion, answerLocal } from "../lib/localqa.js";
import { askLedger, runTool } from "../lib/assistant.js";

const ramesh = () => buildInsights(listEntries(openMemoryDb(), { workerId: 1 }), new Date(), { dailyRate: 700 });

test("isQuestion: questions yes, wage sentences and numbers no", () => {
  for (const q of ["मैं कैसे काम कर रहा हूँ", "इस हफ्ते मैंने कितना कमाया", "which contractor is slowest to pay me?", "naa lekkalu ela unnayi", "am i doing ok"]) assert.equal(isQuestion(q), true, q);
  for (const q of ["aaj Raju ke liye kaam kiya", "worked 8 hours for Raju, 800 rupees", "Raju ne 2000 diye", "आज राजू के लिए काम किया"]) assert.equal(isQuestion(q), false, q);
});

test("answerLocal: earnings, ranking, disputes, pending, status and help are answered in all 3 languages", () => {
  const i = ramesh();
  for (const q of ["इस हफ्ते मैंने कितना कमाया", "how much did I earn this week", "which contractor should I be careful with", "kisne aapatti ki", "what is pending approval", "मैं कैसे काम कर रहा हूँ", "what can you do"]) {
    const a = answerLocal({ text: q, insights: i, name: "Ramesh" });
    assert.ok(a && a.hi && a.te && a.en, q);
  }
  assert.match(answerLocal({ text: "how much did I earn this week", insights: i }).en, /This week: \d+ days?/);
  assert.match(answerLocal({ text: "why was my record disputed", insights: i }).en, /Site band tha/);
});

test("answerLocal: an unknown topic returns null so the AI can take over", () => {
  assert.equal(answerLocal({ text: "what is the capital of France", insights: ramesh() }), null);
});

test("assistant get_insights tool is server-computed and scoped to the worker", () => {
  const db = openMemoryDb();
  const r = runTool(db, 1, "get_insights", {});
  assert.equal(r.total_owed_to_worker, 4000);
  assert.ok(r.contractors.find((c) => c.name === "Raju"));
  assert.ok(Array.isArray(r.warnings));
});

test("assistant reports why it failed (quota) while still returning null", async () => {
  let reason = null;
  const r = await askLedger({ db: openMemoryDb(), workerId: 1, question: "how am I doing" }, {
    env: { OPENAI_API_KEY: "x" }, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }), onError: (e) => { reason = e; },
  });
  assert.equal(r, null);
  assert.equal(reason, "quota");
});
