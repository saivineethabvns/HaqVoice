import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, normalizePhone, validateRegistration, makeSession, readSession, checkLock, recordFail, clearFails } from "../lib/auth.js";
import { openMemoryDb, DEMO_PASSWORD } from "../lib/db.js";

test("password hashing", () => {
  const h = hashPassword("correct horse");
  assert.ok(verifyPassword("correct horse", h));
  assert.ok(!verifyPassword("wrong", h));
  assert.ok(!verifyPassword("", h));
  assert.ok(!verifyPassword("x", null));
});

test("phone numbers are normalised", () => {
  assert.equal(normalizePhone("98765 43210"), "9876543210");
  assert.equal(normalizePhone("+91 98765-43210"), "9876543210");
  assert.equal(normalizePhone("09876543210"), "9876543210");
  assert.equal(normalizePhone("12345"), null);
  assert.equal(normalizePhone("5876543210"), null);
});

test("registration validation", () => {
  const ok = validateRegistration({ role: "worker", name: "Sita Devi", phone: "9876543210", password: "longenough", language: "te" });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.value.language, "te");
  const bad = validateRegistration({ role: "admin", name: "S", phone: "1", password: "short" });
  assert.deepEqual(bad.errors.sort(), ["name", "password", "phone", "role"]);
});

test("session cookie is signed, carries the role, and expires", () => {
  const now = 1_000_000;
  const c = makeSession("worker", 7, now);
  assert.deepEqual(readSession(c, now + 1000), { role: "worker", id: 7 });
  assert.equal(readSession(c.replace(/^worker/, "contractor"), now + 1000), null); // role swap is detected
  assert.equal(readSession(c.replace(".7.", ".8."), now + 1000), null); // forged id
  assert.equal(readSession(c, now + 13 * 3600 * 1000), null); // expired
  assert.equal(readSession("", now), null);
  assert.equal(readSession("garbage", now), null);
});

test("five wrong passwords lock that account for a minute", () => {
  const now = 5_000;
  for (let i = 0; i < 5; i++) recordFail("9999999999", now);
  assert.ok(checkLock("9999999999", now + 1000) > 0);
  assert.equal(checkLock("9999999999", now + 61_000), 0);
  clearFails("9999999999");
});

test("seeded demo accounts can log in", () => {
  const db = openMemoryDb();
  const w = db.prepare("SELECT password_hash FROM workers WHERE phone = '9876543210'").get();
  const c = db.prepare("SELECT password_hash FROM contractors WHERE phone = '9988776655'").get();
  assert.ok(verifyPassword(DEMO_PASSWORD, w.password_hash));
  assert.ok(verifyPassword(DEMO_PASSWORD, c.password_hash));
  assert.ok(!verifyPassword("nope", w.password_hash));
});

import { spokenDigits, spokenPhone, spokenPassword } from "../lib/voicelogin.js";

test("voice login: spoken digits, digit words and 'double'", () => {
  assert.equal(spokenPhone("9 0 0 0 0 0 0 0 0 1"), "9000000001");
  assert.equal(spokenPhone("nine zero zero zero zero zero zero zero zero one"), "9000000001");
  assert.equal(spokenPhone("नौ शून्य शून्य शून्य शून्य शून्य शून्य शून्य शून्य एक"), "9000000001");
  assert.equal(spokenPhone("తొమ్మిది సున్నా సున్నా సున్నా సున్నా సున్నా సున్నా సున్నా సున్నా రెండు"), "9000000002");
  assert.equal(spokenPhone("nine double zero double zero double zero double zero one"), "9000000001");
  assert.equal(spokenPhone("nine triple zero triple zero double zero one"), "9000000001");
});

test("voice login: bad numbers are rejected", () => {
  assert.equal(spokenPhone("one two three"), null);
  assert.equal(spokenPhone("hello there"), null);
});

test("voice login: spoken password", () => {
  assert.equal(spokenPassword("haq voice one"), "haqvoice1");
  assert.equal(spokenPassword("Haqvoice 1"), "haqvoice1");
});

import { isPin, verifyCredential } from "../lib/auth.js";
import { spokenPin } from "../lib/voicelogin.js";

test("a 4-digit PIN logs in without a password; a password still works", () => {
  const user = { password_hash: hashPassword("longenough"), pin_hash: hashPassword("4821") };
  assert.ok(verifyCredential("4821", user));
  assert.ok(verifyCredential("longenough", user));
  assert.ok(!verifyCredential("1234", user));
  assert.ok(!verifyCredential("4821", { password_hash: hashPassword("4821"), pin_hash: null })); // a PIN never matches the password hash
  assert.ok(isPin("0042") && !isPin("123") && !isPin("12345") && !isPin("12a4"));
});

test("registration: a PIN alone is enough, a bad PIN is rejected", () => {
  assert.deepEqual(validateRegistration({ role: "worker", name: "Sita Devi", phone: "9876543210", pin: "4821" }).errors, []);
  assert.ok(validateRegistration({ role: "worker", name: "Sita Devi", phone: "9876543210", pin: "48" }).errors.includes("pin"));
  assert.ok(validateRegistration({ role: "worker", name: "Sita Devi", phone: "9876543210" }).errors.includes("password"));
});

test("a spoken PIN becomes four digits", () => {
  assert.equal(spokenPin("one two three four"), "1234");
  assert.equal(spokenPin("चार आठ दो एक"), "4821");
  assert.equal(spokenPin("one two three"), null);
});

import { phoneFromDigits } from "../lib/voicelogin.js";
test("spoken phone numbers: separators, transliterated digit words, English homophones, split in two parts", () => {
  assert.equal(spokenPhone("98765-43210"), "9876543210");
  assert.equal(spokenPhone("+91 98765 43210"), "9876543210");
  assert.equal(spokenPhone("नाइन एट सेवन सिक्स फाइव फोर थ्री टू वन ज़ीरो"), "9876543210");
  assert.equal(spokenPhone("నైన్ ఎయిట్ సెవెన్ సిక్స్ ఫైవ్ ఫోర్ త్రీ టూ వన్ జీరో"), "9876543210");
  assert.equal(spokenPhone("nine eight seven six five four three two one oh"), "9876543210");
  assert.equal(phoneFromDigits(spokenDigits("98765") + spokenDigits("43210")), "9876543210");
});

import { detectNav as _detectNav } from "../lib/nav.js";
test("voice navigation: logout, bare wages, and a real wage sentence is not navigation", () => {
  assert.equal(_detectNav("log out").type, "logout");
  assert.equal(_detectNav("लॉग आउट").type, "logout");
  assert.equal(_detectNav("లాగ్ అవుట్").type, "logout");
  assert.equal(_detectNav("wages").href, "/wages");
  assert.equal(_detectNav("मेरी मज़दूरी").href, "/wages");
  assert.equal(_detectNav("Raju ne majdoori nahi di"), null);
  assert.equal(_detectNav("records").href, "/records");
  assert.equal(_detectNav("show confirmed records").href, "/records?filter=confirmed");
  assert.equal(_detectNav("पक्के रिकॉर्ड दिखाओ").href, "/records?filter=confirmed");
  assert.equal(_detectNav("pending records").href, "/records?filter=pending");
  assert.equal(_detectNav("how many are pending"), null);
  assert.equal(_detectNav("कितने रिकॉर्ड पक्के हैं"), null);
  assert.equal(_detectNav("ఎన్ని పెండింగ్ ఉన్నాయి"), null);
});
