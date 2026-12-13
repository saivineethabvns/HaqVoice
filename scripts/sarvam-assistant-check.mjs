import { openMemoryDb } from "../lib/db.js";
import { askLedger } from "../lib/assistant.js";
const db = openMemoryDb();
const qs = [
  ["how much does Raju owe me and is anything disputed?", "en"],
  ["मैं कैसे काम कर रहा हूँ?", "hi"],
  ["which contractor is slowest to pay me", "en"],
  ["Suresh ka kitna baki hai", "hi"],
];
for (const [q, lang] of qs) {
  let err = null;
  const t0 = Date.now();
  const r = await askLedger({ db, workerId: 1, question: q, lang }, { env: process.env, onError: (e, detail) => { err = detail ? `${e}: ${detail}` : e; } });
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${JSON.stringify(q)} =>`, r ? `${r.text}  [tools: ${r.tools.join(", ")}]` : `null (${err ?? "no tool used or answer not grounded in data"})`);
}
