import { openMemoryDb } from "../lib/db.js";
import { askLedger } from "../lib/assistant.js";
let n = 0;
const fetchImpl = async (url, opts) => {
  const t0 = Date.now(); n++;
  let r; try { r = await fetch(url, opts); } catch (e) { console.log("fetch threw:", e.message, e.cause?.message ?? "", url, Object.keys(opts)); throw e; }
  const text = await r.text();
  console.log(`round ${n}: status ${r.status} ${((Date.now() - t0) / 1000).toFixed(1)}s`, text.slice(0, 160).replace(/\s+/g, " "));
  return { ok: r.ok, status: r.status, json: async () => JSON.parse(text) };
};
const r = await askLedger({ db: openMemoryDb(), workerId: 1, question: "how much does Raju owe me?", lang: "en" }, { env: process.env, fetchImpl, onError: (e) => console.log("onError:", e) });
console.log("result:", r);
