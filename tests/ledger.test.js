import test from "node:test";
import assert from "node:assert/strict";
import { openMemoryDb } from "../lib/db.js";
import {
  addEntry, resolveEntry, summarise, listEntries, listContractors,
  createLink, getLink, respondViaToken, listEvents, LINK_VALID_DAYS,
} from "../lib/ledger.js";

const RAMESH = 1, LAKSHMI = 2, DANIEL = 3;
const RAJU = 1, SURESH = 2;
const day = "2030-01-15"; // far from the seed dates (which are relative to today)
const work = (over = {}) => ({ workerId: RAMESH, contractorId: RAJU, kind: "work", date: day, days: 1, hours: 8, rate: 800, amount: 800, ...over });

test("pitch story: 12 days at 800, 7000 paid, 2600 owed by Raju", () => {
  const db = openMemoryDb();
  const raju = summarise(db, RAMESH).byContractor.find((c) => c.name === "Raju");
  assert.equal(raju.confirmed.earned, 9600);
  assert.equal(raju.confirmed.paid, 7000);
  assert.equal(raju.confirmed.balance, 2600);
});

test("balances are per contractor and add up to the overall balance", () => {
  const db = openMemoryDb();
  const s = summarise(db, RAMESH);
  assert.deepEqual(s.byContractor.map((c) => c.name), ["Raju", "Suresh"]);
  const suresh = s.byContractor.find((c) => c.name === "Suresh");
  assert.equal(suresh.confirmed.balance, 1400); // 2 confirmed days at 700; the 500 payment is still pending
  assert.equal(s.confirmed.balance, 2600 + 1400);
});

test("pending and disputed entries are not in the confirmed balance", () => {
  const db = openMemoryDb();
  const raju = summarise(db, RAMESH).byContractor.find((c) => c.name === "Raju");
  assert.equal(raju.pending.earned, 800);
  assert.equal(raju.disputed.count, 1);
  assert.equal(raju.ifAllPendingAccepted, 3400);
});

test("a new entry starts pending and only counts once the contractor confirms", () => {
  const db = openMemoryDb();
  const before = summarise(db, LAKSHMI).confirmed.balance;
  const r = addEntry(db, work({ workerId: LAKSHMI, contractorId: SURESH, rate: 600, amount: 600 }));
  assert.ok(r.ok);
  assert.equal(summarise(db, LAKSHMI).confirmed.balance, before);
  assert.ok(resolveEntry(db, r.id, { status: "confirmed", contractorId: SURESH }).ok);
  assert.equal(summarise(db, LAKSHMI).confirmed.balance, before + 600);
});

test("a workday's wage counts once: hours never multiply the wage", () => {
  const db = openMemoryDb();
  const r = addEntry(db, work({ hours: 8, rate: 800, amount: 800 }));
  assert.ok(r.ok);
  const e = listEntries(db, { workerId: RAMESH }).find((x) => x.id === r.id);
  assert.equal(e.amount, 800);
  assert.equal(e.hours, 8);
});

test("a second work entry for the same worker, contractor and day is a duplicate", () => {
  const db = openMemoryDb();
  assert.ok(addEntry(db, work()).ok);
  const again = addEntry(db, work({ amount: 900, rate: 900 }));
  assert.equal(again.ok, false);
  assert.deepEqual(again.errors, ["duplicate"]);
  // a different contractor on the same day is fine
  assert.ok(addEntry(db, work({ contractorId: SURESH })).ok);
});

test("a disputed day can be recorded again", () => {
  const db = openMemoryDb();
  const first = addEntry(db, work());
  resolveEntry(db, first.id, { status: "disputed", reason: "Not on site" });
  assert.ok(addEntry(db, work()).ok);
});

test("dispute needs a reason; the original entry is kept and marked disputed", () => {
  const db = openMemoryDb();
  const r = addEntry(db, work());
  assert.equal(resolveEntry(db, r.id, { status: "disputed", reason: "  " }).ok, false);
  assert.ok(resolveEntry(db, r.id, { status: "disputed", reason: "Was absent" }).ok);
  const e = listEntries(db, { workerId: RAMESH }).find((x) => x.id === r.id);
  assert.equal(e.status, "disputed");
  assert.equal(e.disputeReason, "Was absent");
  assert.equal(e.amount, 800);
});

test("an entry can only be resolved once, and only by its own contractor", () => {
  const db = openMemoryDb();
  const r = addEntry(db, { workerId: DANIEL, contractorId: RAJU, kind: "payment", date: day, amount: 200 });
  const wrong = resolveEntry(db, r.id, { status: "confirmed", contractorId: SURESH });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.forbidden, true);
  assert.ok(resolveEntry(db, r.id, { status: "confirmed", contractorId: RAJU }).ok);
  assert.equal(resolveEntry(db, r.id, { status: "disputed", reason: "changed my mind", contractorId: RAJU }).ok, false);
});

test("validation: bad amount, date, worker, contractor", () => {
  const db = openMemoryDb();
  assert.equal(addEntry(db, work({ amount: -5 })).ok, false);
  assert.equal(addEntry(db, work({ date: "tomorrow" })).ok, false);
  assert.equal(addEntry(db, work({ workerId: 999 })).ok, false);
  assert.equal(addEntry(db, work({ contractorId: 999 })).ok, false);
  assert.equal(addEntry(db, work({ contractorId: undefined })).ok, false);
});

test("identical pending payment is a duplicate", () => {
  const db = openMemoryDb();
  const p = { workerId: DANIEL, contractorId: RAJU, kind: "payment", date: day, amount: 300 };
  assert.ok(addEntry(db, p).ok);
  assert.deepEqual(addEntry(db, p).errors, ["duplicate"]);
});

test("contractors carry spelling aliases for name matching", () => {
  const raju = listContractors(openMemoryDb()).find((c) => c.name === "Raju");
  assert.ok(raju.aliases.includes("raju") && raju.aliases.includes("राजू") && raju.aliases.includes("రాజు"));
});

// ---------- confirmation links ----------

test("a link is valid for 7 days, and the same pending entry reuses its link", () => {
  const db = openMemoryDb();
  const now = new Date("2030-01-15T10:00:00Z");
  const { id } = addEntry(db, work());
  const link = createLink(db, id, now);
  assert.ok(link.ok);
  assert.equal(new Date(link.expiresAt) - now, LINK_VALID_DAYS * 24 * 3600 * 1000);
  assert.equal(createLink(db, id, now).token, link.token);
  assert.equal(getLink(db, link.token, now).state, "valid");
});

test("the contractor confirms through the link", () => {
  const db = openMemoryDb();
  const { id } = addEntry(db, work());
  const { token } = createLink(db, id);
  assert.ok(respondViaToken(db, token, { status: "confirmed" }).ok);
  assert.equal(listEntries(db, { workerId: RAMESH }).find((e) => e.id === id).status, "confirmed");
  assert.equal(getLink(db, token).state, "answered");
  assert.equal(respondViaToken(db, token, { status: "disputed", reason: "x" }).ok, false);
});

test("disputing through the link needs a reason", () => {
  const db = openMemoryDb();
  const { id } = addEntry(db, work());
  const { token } = createLink(db, id);
  assert.equal(respondViaToken(db, token, { status: "disputed", reason: "" }).ok, false);
  assert.ok(respondViaToken(db, token, { status: "disputed", reason: "Site closed" }).ok);
  assert.equal(listEntries(db, { workerId: RAMESH }).find((e) => e.id === id).disputeReason, "Site closed");
});

test("an expired link cannot be used and the entry stays pending (silence is never agreement)", () => {
  const db = openMemoryDb();
  const created = new Date("2030-01-15T10:00:00Z");
  const { id } = addEntry(db, work());
  const { token } = createLink(db, id, created);
  const later = new Date(created.getTime() + 8 * 24 * 3600 * 1000);
  assert.equal(getLink(db, token, later).state, "expired");
  const res = respondViaToken(db, token, { status: "confirmed" }, later);
  assert.equal(res.ok, false);
  assert.equal(res.expired, true);
  assert.equal(listEntries(db, { workerId: RAMESH }).find((e) => e.id === id).status, "pending");
  // a new link can be made after expiry
  assert.notEqual(createLink(db, id, later).token, token);
});

test("unknown tokens are rejected", () => {
  const db = openMemoryDb();
  assert.equal(getLink(db, "nope"), null);
  assert.equal(respondViaToken(db, "nope", { status: "confirmed" }).notFound, true);
});

test("every action is logged with who did it", () => {
  const db = openMemoryDb();
  const { id } = addEntry(db, work());
  const { token } = createLink(db, id);
  respondViaToken(db, token, { status: "confirmed" });
  assert.deepEqual(listEvents(db, id).map((e) => `${e.actor}:${e.action}`), ["worker:created", "worker:link_created", "contractor:confirmed"]);
});

import { cleanLocation } from "../lib/ledger.js";
test("location proof: stored with the entry, junk ignored, never required", () => {
  assert.equal(cleanLocation({ lat: 91, lng: 0 }), null);
  assert.equal(cleanLocation({ lat: "x", lng: 0 }), null);
  assert.equal(cleanLocation(null), null);
  assert.deepEqual(cleanLocation({ lat: 17.385044, lng: 78.486671, accuracy: 12.4 }), { lat: 17.38504, lng: 78.48667, accuracy: 12 });
  const db = openMemoryDb();
  const w = db.prepare("SELECT id FROM workers ORDER BY id").get().id, c = db.prepare("SELECT id FROM contractors ORDER BY id").get().id;
  const base = { workerId: w, contractorId: c, kind: "payment", amount: 123, source: "voice" };
  const a = addEntry(db, { ...base, date: "2030-01-01", location: { lat: 17.385, lng: 78.4867, accuracy: 20 } });
  const b = addEntry(db, { ...base, date: "2030-01-02", location: { lat: 500, lng: 0 } });
  const rows = listEntries(db, { workerId: w });
  assert.equal(rows.find((r) => r.id === a.id).locLat, 17.385);
  assert.equal(rows.find((r) => r.id === b.id).locLat, null);
});
