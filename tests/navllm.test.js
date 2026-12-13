import { test } from "node:test";
import assert from "node:assert/strict";
import { toNav, navigateWithLlm } from "../lib/navllm.js";

test("count questions are never sent to the navigator", async () => {
  let called = false;
  const r = await navigateWithLlm("how many are pending?", { env: { LLM_BASE_URL: "http://x" }, fetchImpl: async () => { called = true; return { ok: false }; } });
  assert.equal(r, null);
  assert.equal(called, false);
});

test("model choices map to app navigation", () => {
  assert.deepEqual(toNav({ target: "records", records_filter: "confirmed" }), { type: "route", href: "/records?filter=confirmed", key: "records_confirmed", filter: "confirmed" });
  assert.equal(toNav({ target: "records" }).href, "/records");
  assert.equal(toNav({ target: "records", records_filter: "disputed" }).type, "disputes");
  assert.equal(toNav({ target: "wages" }).href, "/wages");
  assert.equal(toNav({ target: "home" }).type, "back");
  assert.equal(toNav({ target: "language", language: "te" }).lang, "te");
  assert.equal(toNav({ target: "language", language: "xx" }), null);
  assert.equal(toNav({ target: "none" }), null);
  assert.equal(toNav({ target: "launch_missiles" }), null);
  assert.equal(toNav(null), null);
});

test("navigateWithLlm returns the destination the model chose, and null on failure", async () => {
  const env = { LLM_BASE_URL: "http://x" };
  const ok = async () => ({ ok: true, json: async () => ({ choices: [{ message: { tool_calls: [{ function: { name: "go", arguments: JSON.stringify({ target: "records", records_filter: "pending" }) } }] } }] }) });
  assert.equal((await navigateWithLlm("show me what is waiting", { env, fetchImpl: ok })).href, "/records?filter=pending");
  assert.equal(await navigateWithLlm("x", { env, fetchImpl: async () => ({ ok: false }) }), null);
  assert.equal(await navigateWithLlm("x", { env, fetchImpl: async () => { throw new Error("net"); } }), null);
  assert.equal(await navigateWithLlm("x", { env: {}, fetchImpl: ok }), null);
});
