import test from "node:test";
import assert from "node:assert/strict";
import { hashPin, verifyPin, makeSession, readSession, checkLock, recordFail, clearFails } from "../lib/auth.js";
import { openMemoryDb } from "../lib/db.js";

test("PIN hashing", () => {
  const h = hashPin("1234");
  assert.ok(verifyPin("1234", h));
  assert.ok(!verifyPin("1235", h));
  assert.ok(!verifyPin("12", h));
  assert.ok(!verifyPin("1234", null));
});

test("session cookie is signed and expires", () => {
  const now = 1_000_000;
  const c = makeSession(7, now);
  assert.equal(readSession(c, now + 1000), 7);
  assert.equal(readSession(c.replace(/^7/, "8"), now + 1000), null); // forged worker id
  assert.equal(readSession(c, now + 13 * 3600 * 1000), null); // expired
  assert.equal(readSession("", now), null);
  assert.equal(readSession("garbage", now), null);
});

test("five wrong PINs lock that worker for a minute", () => {
  const now = 5_000;
  for (let i = 0; i < 5; i++) recordFail(99, now);
  assert.ok(checkLock(99, now + 1000) > 0);
  assert.equal(checkLock(99, now + 61_000), 0);
  clearFails(99);
});

test("seeded demo workers can log in with their PINs", () => {
  const db = openMemoryDb();
  const r = db.prepare("SELECT pin_hash FROM workers WHERE name = 'Ramesh Kumar'").get();
  assert.ok(verifyPin("1111", r.pin_hash));
  assert.ok(!verifyPin("0000", r.pin_hash));
});
