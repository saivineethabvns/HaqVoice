import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, transcribe, allow, WISPR_URL } from "../lib/wispr.js";
import { downsample, encodeWav, toBase64 } from "../lib/wav.js";

const env = { WISPR_API_KEY: "fl-test" };
const audio = "A".repeat(200);
const okFetch = (text) => async (url, init) => ({ ok: true, json: async () => ({ text, detected_language: "hi" }), url, init });

test("request follows the Wispr schema: forced language, dictionary, app context", () => {
  const r = buildRequest({ audio, lang: "te", dictionary: ["Raju"] });
  assert.deepEqual(r.language, ["te"]);
  assert.deepEqual(r.context.dictionary_context, ["HaqVoice", "Raju"]);
  assert.equal(buildRequest({ audio, lang: "xx" }).language[0], "en");
});

test("transcribe sends the key as a Bearer header and returns the text", async () => {
  let seen;
  const r = await transcribe({ audio, lang: "hi" }, { env, fetchImpl: async (u, i) => { seen = { u, i }; return { ok: true, json: async () => ({ text: " आज राजू के लिए काम किया " }) }; } });
  assert.deepEqual([r.ok, r.text], [true, "आज राजू के लिए काम किया"]);
  assert.equal(seen.u, WISPR_URL);
  assert.equal(seen.i.headers.authorization, "Bearer fl-test");
  assert.equal(JSON.parse(seen.i.body).audio, audio);
});

test("transcribe is off without a key and never throws", async () => {
  assert.equal((await transcribe({ audio, lang: "hi" }, { env: {}, fetchImpl: okFetch("x") })).reason, "disabled");
  assert.equal((await transcribe({ audio, lang: "hi" }, { env, fetchImpl: async () => { throw new Error("down"); } })).ok, false);
  assert.equal((await transcribe({ audio, lang: "hi" }, { env, fetchImpl: async () => ({ ok: false, status: 401 }) })).reason, "wispr 401");
  assert.equal((await transcribe({ audio, lang: "hi" }, { env, fetchImpl: async () => ({ ok: true, json: async () => ({}) }) })).reason, "bad response");
  assert.equal((await transcribe({ audio: "", lang: "hi" }, { env, fetchImpl: okFetch("x") })).ok, false);
});

test("rate limit allows 30 a minute per caller", () => {
  const t = 1_000_000;
  for (let i = 0; i < 30; i++) assert.ok(allow("1.2.3.4", t + i));
  assert.equal(allow("1.2.3.4", t + 31), false);
  assert.ok(allow("5.6.7.8", t + 31));
  assert.ok(allow("1.2.3.4", t + 61_000));
});

test("WAV encoding: 16 kHz mono 16-bit PCM with a correct header", () => {
  const src = new Float32Array(48000).fill(0.5); // 1 s at 48 kHz
  const pcm = downsample(src, 48000);
  assert.equal(pcm.length, 16000);
  const wav = encodeWav(pcm);
  const v = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  assert.equal(v.getUint16(22, true), 1);       // mono
  assert.equal(v.getUint32(24, true), 16000);   // sample rate
  assert.equal(v.getUint16(34, true), 16);      // bits
  assert.equal(v.getUint32(40, true), 32000);   // data bytes
  assert.equal(wav.length, 44 + 32000);
  assert.ok(toBase64(wav).length > 40000);
});
