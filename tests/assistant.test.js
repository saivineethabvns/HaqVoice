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
  assert.deepEqual(out.tools, ["get_balance"]);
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
