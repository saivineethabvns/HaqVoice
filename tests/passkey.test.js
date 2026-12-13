import { test } from "node:test";
import assert from "node:assert/strict";
import { putChallenge, takeChallenge, relyingParty } from "../lib/passkey.js";

test("a challenge can be used only once (replay protection)", () => {
  const id = putChallenge({ kind: "login", challenge: "abc" });
  assert.equal(takeChallenge(id).challenge, "abc");
  assert.equal(takeChallenge(id), null);
});

test("a challenge expires after 5 minutes", () => {
  const id = putChallenge({ kind: "login", challenge: "x" }, 1000);
  assert.equal(takeChallenge(id, 1000 + 5 * 60_000 + 1), null);
});

test("unknown challenge ids are rejected", () => {
  assert.equal(takeChallenge("nope"), null);
  assert.equal(takeChallenge(undefined), null);
});

test("relying party comes from the request host", () => {
  const req = new Request("http://localhost:3000/api/x", { headers: { host: "haqvoice.onrender.com", "x-forwarded-proto": "https" } });
  assert.deepEqual(relyingParty(req), { rpID: "haqvoice.onrender.com", origin: "https://haqvoice.onrender.com" });
});
