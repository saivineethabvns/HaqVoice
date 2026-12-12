import test from "node:test";
import assert from "node:assert/strict";
import { detectNav, entryMessage, disputesMessage, wagesMessage } from "../lib/nav.js";

test("navigation commands", () => {
  assert.deepEqual(detectNav("show my records"), { type: "route", href: "/records", key: "records" });
  assert.equal(detectNav("मेरे रिकॉर्ड दिखाओ").href, "/records");
  assert.equal(detectNav("go back").type, "back");
  assert.equal(detectNav("help me").type, "help");
  assert.equal(detectNav("repeat").type, "repeat");
  assert.equal(detectNav("stop").type, "stop");
  assert.deepEqual(detectNav("change my language to Telugu"), { type: "lang", lang: "te" });
  assert.equal(detectNav("why was my record rejected").type, "disputes");
});

test("wage sentences are never treated as navigation", () => {
  assert.equal(detectNav("aaj Raju ke liye 8 ghante kaam kiya 800 rupaye"), null);
  assert.equal(detectNav("worked for Raju today"), null);
  assert.equal(detectNav("record work"), null);
  assert.equal(detectNav("मुझे काम दर्ज करना है"), null);
  assert.equal(detectNav(""), null);
});

test("spoken summaries", () => {
  const e = { kind: "work", amount: 800, status: "disputed", contractorName: "Raju", disputeReason: "6 hours only" };
  const m = entryMessage(e, "11 December");
  assert.match(m.en, /800 rupees, disputed by the contractor/);
  assert.match(m.en, /6 hours only/);
  assert.ok(m.hi && m.te);
  assert.match(disputesMessage([e]).en, /6 hours only/);
  assert.match(disputesMessage([]).en, /No contractor/);
  assert.match(wagesMessage({ confirmed: { earned: 11000, paid: 7000, balance: 4000 } }).en, /11,000.*7,000.*4,000/);
});
