import test from "node:test";
import assert from "node:assert/strict";
import { llmEnabled, llmRequest, stripThink, validateLlmResult, interpretWithLlm } from "../lib/llm.js";
import { stateFor } from "../lib/dialog.js";
import { openMemoryDb } from "../lib/db.js";
import { listContractors } from "../lib/ledger.js";

const contractors = listContractors(openMemoryDb());
const today = "2026-11-30";
const ctx = (text) => ({ text, contractors, today });

test("off by default: no key means no AI and no network call", async () => {
  assert.equal(llmEnabled({}), false);
  let called = false;
  const out = await interpretWithLlm({ text: "Raju ke site pe kaam kiya", contractors, today }, { env: {}, fetchImpl: () => { called = true; } });
  assert.equal(out, null);
  assert.equal(called, false);
});

test("a good extraction becomes the same shape as the rule parser's", () => {
  const p = validateLlmResult(
    { intent: "record_work", contractor_name: "Raju", date: "today", hours: 8, daily_wage: 800 },
    ctx("Aaj Raju ke site pe 8 ghante kaam kiya, 800 rupaye daily")
  );
  assert.equal(p.intent, "work");
  assert.equal(p.contractorName, "Raju");
  assert.equal(p.hours, 8);
  assert.equal(p.days, 1);
  assert.equal(p.rate, 800);
  assert.equal(p.amount, 800);
  assert.equal(p.date, "2026-11-30");
  assert.equal(p.source, "llm");
  assert.deepEqual(p.missing, []);
  assert.equal(stateFor(p, today).state, "confirm"); // still goes through the read-back
});

test("an invented number is dropped and asked about, never saved", () => {
  const p = validateLlmResult({ intent: "record_work", contractor_name: "Raju", date: "today", hours: 8, daily_wage: 900 }, ctx("Raju ke liye 8 ghante kaam kiya, 800 rupaye"));
  assert.equal(p.rate, undefined);
  assert.deepEqual(p.missing, ["rate"]);
  assert.equal(stateFor(p, today).state, "ask");
});

test("spoken number words count as said", () => {
  const p = validateLlmResult({ intent: "record_payment", contractor_name: "Suresh", amount: 500 }, ctx("Suresh ne paanch sau rupaye diye"));
  assert.equal(p.amount, 500);
});

test("an unknown contractor is not accepted: the worker is asked", () => {
  const p = validateLlmResult({ intent: "record_work", contractor_name: "Mohan", daily_wage: 800 }, ctx("Mohan ke liye kaam kiya 800 rupaye"));
  assert.equal(p.contractorId, undefined);
  assert.ok(p.missing.includes("contractor"));
});

test("dates are worked out in code from a fixed set of words", () => {
  const y = validateLlmResult({ intent: "record_payment", contractor_name: "Raju", date: "yesterday", amount: 2000 }, ctx("Raju ne kal 2000 diye"));
  assert.equal(y.date, "2026-11-29");
  const odd = validateLlmResult({ intent: "record_payment", contractor_name: "Raju", date: "2020-01-01", amount: 2000 }, ctx("Raju 2000 diye"));
  assert.equal(odd.date, "2026-11-30");
});

test("garbage from the model is rejected", () => {
  for (const raw of [null, "text", {}, { intent: "delete_everything" }, { intent: "unknown" }]) {
    assert.equal(validateLlmResult(raw, ctx("x")), null);
  }
});

test("check_balance needs no numbers", () => {
  const p = validateLlmResult({ intent: "check_balance", contractor_name: "Raju" }, ctx("Raju se kitna lena hai"));
  assert.equal(p.intent, "balance");
  assert.equal(p.contractorName, "Raju");
});

test("full call with a fake API: forced tool call, sends only the sentence and contractor names", async () => {
  let seen;
  const fakeFetch = async (url, init) => {
    seen = { url, body: JSON.parse(init.body), headers: init.headers };
    return { ok: true, json: async () => ({ choices: [{ message: { tool_calls: [{ id: "c1", type: "function", function: { name: "record", arguments: JSON.stringify({ intent: "record_work", contractor_name: "Raju", date: "today", hours: 8, daily_wage: 800 }) } }] } }] }) };
  };
  const out = await interpretWithLlm(
    { text: "Aaj Raju ke site pe 8 ghante kaam kiya, 800 rupaye daily", contractors, today },
    { env: { OPENAI_API_KEY: "test-key" }, fetchImpl: fakeFetch }
  );
  assert.equal(out.rate, 800);
  assert.equal(seen.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(seen.headers.authorization, "Bearer test-key");
  assert.deepEqual(seen.body.tool_choice, { type: "function", function: { name: "record" } });
  const sent = JSON.stringify(seen.body);
  assert.ok(sent.includes("Raju") && sent.includes("Suresh"));
  assert.ok(!/Ramesh|Lakshmi|Daniel/.test(sent), "worker names must not be sent");
});

test("errors, bad statuses and timeouts fall back to null instead of throwing", async () => {
  const env = { OPENAI_API_KEY: "k" };
  const args = { text: "Raju kaam 800", contractors, today };
  assert.equal(await interpretWithLlm(args, { env, fetchImpl: async () => { throw new Error("network down"); } }), null);
  assert.equal(await interpretWithLlm(args, { env, fetchImpl: async () => ({ ok: false, status: 500 }) }), null);
  assert.equal(await interpretWithLlm(args, { env, fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [] }) }) }), null);
  const hang = (_u, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  assert.equal(await interpretWithLlm(args, { env, fetchImpl: hang, timeoutMs: 20 }), null);
});


test("llm config: OpenAI by default, Ollama via LLM_BASE_URL (no key needed)", () => {
  assert.equal(llmEnabled({}), false);
  assert.equal(llmEnabled({ OPENAI_API_KEY: "k" }), true);
  assert.equal(llmEnabled({ LLM_BASE_URL: "http://localhost:11434/v1" }), true);
  const o = llmRequest({ OPENAI_API_KEY: "k" });
  assert.equal(o.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(o.headers.authorization, "Bearer k");
  assert.ok(o.limit.max_completion_tokens);
  const l = llmRequest({ LLM_BASE_URL: "http://localhost:11434/v1/" });
  assert.equal(l.url, "http://localhost:11434/v1/chat/completions");
  assert.equal(l.headers.authorization, undefined);
  assert.ok(l.limit.max_tokens);
});

test("llm config: <think> blocks are removed from answers", () => {
  assert.equal(stripThink("<think>hmm\nlet me see</think>\nRaju owes 2600."), "Raju owes 2600.");
});
