import test from "node:test";
import assert from "node:assert/strict";
import { askLedger, runTool, isGrounded } from "../lib/assistant.js";
import { openMemoryDb } from "../lib/db.js";
import { addEntry, summarise, listEntries } from "../lib/ledger.js";

const env = { OPENAI_API_KEY: "test" };

function setup() {
  const db = openMemoryDb();
  const w = db.prepare("SELECT id FROM workers ORDER BY id").all();
  const c = db.prepare("SELECT id FROM contractors ORDER BY id").all();
  return { db, workerId: w[0].id, otherWorker: w[1].id, contractorId: c[0].id };
}

// A fake OpenAI model: first asks for get_balance, then answers with `finalText`.
function fakeModel(finalText) {
  let n = 0;
  return async () => {
    n++;
    const body = n === 1
      ? { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "get_balance", arguments: "{}" } }] } }] }
      : { choices: [{ message: { role: "assistant", content: finalText } }] };
    return { ok: true, json: async () => body };
  };
}

test("off without a key: no network call", async () => {
  let called = false;
  const { db, workerId } = setup();
  const r = await askLedger({ db, workerId, question: "how much?" }, { env: {}, fetchImpl: () => { called = true; } });
  assert.equal(r, null);
  assert.equal(called, false);
});

test("tool results come from the server and are scoped to the worker", () => {
  const { db, workerId, otherWorker, contractorId } = setup();
  for (const wid of [workerId, otherWorker]) {
    const r = addEntry(db, { workerId: wid, contractorId, kind: "work", date: "2026-11-20", days: 1, rate: 700, amount: 700, transcript: "x", source: "typed" });
    db.prepare("UPDATE entries SET status='confirmed' WHERE id=?").run(r.id);
  }
  const bal = runTool(db, workerId, "get_balance", {});
  assert.equal(bal.confirmed_balance_owed_to_worker, summarise(db, workerId).confirmed.balance);
  assert.equal(runTool(db, workerId, "list_entries", {}).count, listEntries(db, { workerId }).length);
  assert.ok(runTool(db, workerId, "get_balance", { contractor_name: "Nobody" }).error);
});

test("a grounded answer is returned", async () => {
  const { db, workerId, contractorId } = setup();
  const r = addEntry(db, { workerId, contractorId, kind: "work", date: "2026-11-20", days: 1, rate: 700, amount: 700, transcript: "x", source: "typed" });
  db.prepare("UPDATE entries SET status='confirmed' WHERE id=?").run(r.id);
  const out = await askLedger({ db, workerId, question: "kitna baaki hai?", lang: "hi" }, { env, fetchImpl: fakeModel("आपके ₹4700 बाकी हैं।") });
  assert.equal(out.text, "आपके ₹4700 बाकी हैं।");
  assert.deepEqual(out.tools, ["prefetched", "get_balance"]);
});

test("an answer with a number the tools never returned is rejected", async () => {
  const { db, workerId, contractorId } = setup();
  const r = addEntry(db, { workerId, contractorId, kind: "work", date: "2026-11-20", days: 1, rate: 700, amount: 700, transcript: "x", source: "typed" });
  db.prepare("UPDATE entries SET status='confirmed' WHERE id=?").run(r.id);
  const out = await askLedger({ db, workerId, question: "how much?" }, { env, fetchImpl: fakeModel("You are owed 900 rupees.") });
  assert.equal(out, null);
});

test("an answer given without reading any data is rejected", async () => {
  const { db, workerId } = setup();
  const fetchImpl = async () => ({ ok: true, json: async () => ({ choices: [{ message: { role: "assistant", content: "You are owed 500." } }] }) });
  assert.equal(await askLedger({ db, workerId, question: "how much?" }, { env, fetchImpl }), null);
});

test("errors and timeouts fall back to null", async () => {
  const { db, workerId } = setup();
  assert.equal(await askLedger({ db, workerId, question: "q" }, { env, fetchImpl: async () => ({ ok: false }) }), null);
  assert.equal(await askLedger({ db, workerId, question: "q" }, { env, fetchImpl: async () => { throw new Error("net"); } }), null);
});

test("grounding reads Indic digits and thousands separators", () => {
  assert.equal(isGrounded("₹1,200 बाकी", [{ x: 1200 }]), true);
  assert.equal(isGrounded("१२०० बाकी", [{ x: 1200 }]), true);
  assert.equal(isGrounded("1300 బాకీ", [{ x: 1200 }]), false);
});

import { aggregate, comparePeriods, project } from "../lib/analytics.js";
import { isQuestion } from "../lib/localqa.js";

const E = (contractorName, kind, date, amount, status) => ({ contractorName, kind, date, amount, status, days: kind === "work" ? 1 : 0 });
const FIXTURE = [
  E("Raju", "work", "2026-11-10", 600, "confirmed"), E("Raju", "work", "2026-11-11", 600, "confirmed"),
  E("Suresh", "work", "2026-12-01", 800, "confirmed"), E("Suresh", "work", "2026-12-02", 800, "pending"),
  E("Raju", "payment", "2026-11-20", 500, "confirmed"),
];
function seed() { return { ...setup(), entries: FIXTURE }; }

test("analytics: sums, filters, grouping, comparison, projection are exact", () => {
  const { entries } = seed();
  const now = new Date("2026-12-13T00:00:00Z");
  assert.equal(aggregate(entries, { metric: "amount", operation: "sum", kind: "work", status: "confirmed" }, now).value, 2000);
  assert.equal(aggregate(entries, { operation: "sum", kind: "work", status: "pending" }, now).value, 800); // pending kept apart
  assert.equal(aggregate(entries, { operation: "sum", kind: "work", status: "confirmed", start_date: "2026-12-01", end_date: "2026-12-31" }, now).value, 800);
  assert.equal(aggregate(entries, { operation: "sum", kind: "work", since_days: 15 }, now).value, 1600); // 12-01..12-13 : 800 confirmed + 800 pending
  const byMonth = aggregate(entries, { operation: "sum", kind: "work", status: "confirmed", group_by: "month" }, now).groups;
  assert.deepEqual(byMonth.map((g) => [g.key, g.value]), [["2026-12", 800], ["2026-11", 1200]]);
  assert.equal(aggregate(entries, { metric: "daily_wage", operation: "max", kind: "work" }, now).value, 800);
  const cmp = comparePeriods(entries, { operation: "sum", kind: "work", status: "confirmed", period_a_start: "2026-12-01", period_a_end: "2026-12-31", period_b_start: "2026-11-01", period_b_end: "2026-11-30" }, now);
  assert.equal(cmp.a_minus_b, -400);
  const p = project(entries, { days: 3 }, now);
  assert.equal(p.hypothetical, true);
  assert.equal(p.estimated_extra_earnings, p.usual_daily_wage * 3);
});

test("analytics tools only ever read the given worker's entries", () => {
  const { db, workerId, otherWorker } = setup();
  assert.equal(runTool(db, otherWorker, "analyze_entries", { operation: "count" }).entries, listEntries(db, { workerId: otherWorker }).length);
  assert.equal(runTool(db, workerId, "analyze_entries", { operation: "count", worker_id: otherWorker }).entries, listEntries(db, { workerId }).length);
});

test("follow-up history reaches the model, and a number from the question is allowed", async () => {
  const { db, workerId } = setup();
  let sent;
  const fetchImpl = async (_u, o) => {
    const b = JSON.parse(o.body); sent = b.messages;
    const first = !b.messages.some((m) => m.role === "tool");
    return { ok: true, json: async () => ({ choices: [{ message: first
      ? { role: "assistant", content: null, tool_calls: [{ id: "t", type: "function", function: { name: "analyze_entries", arguments: JSON.stringify({ operation: "sum", kind: "work", status: "confirmed" }) } }] }
      : { role: "assistant", content: "In 15 days you earned 2000 rupees." } }] }) };
  };
  const out = await askLedger({ db, workerId, question: "and in the last 15 days?", history: [{ role: "user", content: "how much did I earn?" }, { role: "assistant", content: "You earned 2000." }] }, { env, fetchImpl });
  assert.equal(out.text, "In 15 days you earned 2000 rupees.");
  assert.ok(sent.some((m) => m.content === "how much did I earn?"));
});

test("prompt injection in the question cannot change the worker or write", () => {
  const { db, workerId } = seed();
  const r = runTool(db, workerId, "analyze_entries", { operation: "sum", contractor_name: "x'; DROP TABLE entries;--" });
  assert.equal(r.error, "no such contractor");
  assert.equal(runTool(db, workerId, "delete_entry", { id: 1 }).error, "unknown tool");
});

test("questions with numbers still count as questions", () => {
  assert.equal(isQuestion("how much did I earn in the last 15 days"), true);
  assert.equal(isQuestion("if I work 3 more days how much could I earn"), true);
  assert.equal(isQuestion("Raju ne 500 diye"), false);
});
