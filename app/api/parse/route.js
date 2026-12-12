import { NextResponse } from "next/server";
import { parseYesNo } from "@/lib/parser";
import { understand, answerConfirm, stateFor } from "@/lib/dialog";
import { interpretWithLlm } from "@/lib/llm";
import { askLedger } from "@/lib/assistant";
import { balanceMessage } from "@/lib/messages";
import { getDb } from "@/lib/db";
import { sessionWorkerId } from "@/lib/session";
import { listContractors, summarise } from "@/lib/ledger";

export const dynamic = "force-dynamic";

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * POST {
 *   text, alternatives?, workerId, draft?, hint?, today?   a new utterance, or the answer to a follow-up question
 *   mode: 'answer', text, parsed, today?                   the answer to "Is this correct?" (yes / no / correction)
 *   mode: 'yesno',  text                                   a plain yes / no (for "send a link?")
 * }
 * `today` is the worker's own date (their phone's clock), so "aaj" is right even when the server is in another timezone.
 */
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const text = String(body.text ?? "").slice(0, 400);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today : localToday();

  if (body.mode === "yesno") return NextResponse.json({ answer: parseYesNo(text) });

  const db = getDb();
  const contractors = listContractors(db);

  if (body.mode === "answer") {
    if (!body.parsed) return NextResponse.json({ error: "parsed required" }, { status: 400 });
    return NextResponse.json(answerConfirm({ text, parsed: body.parsed, contractors, today }));
  }

  const me = await sessionWorkerId();
  if (!me) return NextResponse.json({ error: "login required" }, { status: 401 });
  const worker = db.prepare("SELECT id FROM workers WHERE id = ?").get(me);
  if (!worker) return NextResponse.json({ error: "unknown worker" }, { status: 400 });

  const alternatives = Array.isArray(body.alternatives) ? body.alternatives.slice(0, 5).map((a) => String(a).slice(0, 400)) : [];
  const hint = ["work", "payment", "balance"].includes(body.hint) ? body.hint : undefined;
  let out = understand({ text, alternatives, draft: body.draft, contractors, today, hint });
  out.source = "rules";

  // Optional AI fallback: only for a NEW sentence the rules could not understand, and only if a key is configured.
  // It extracts facts; the same checks, the read-back and the worker's "yes" still apply before anything is saved.
  if (out.state === "unknown" && !body.draft) {
    const llm = await interpretWithLlm({ text, contractors, hint, today });
    if (llm) out = { ...stateFor(llm, today), source: "llm" };
  }

  // Still not a record or a balance check? It may be a free-form question about the worker's own records.
  // The assistant uses read-only tools and its answer is checked against the data (see lib/assistant.js).
  if (out.state === "unknown" && !body.draft) {
    const lang = ["hi", "te", "en"].includes(body.lang) ? body.lang : "en";
    const ans = await askLedger({ db, workerId: worker.id, question: text, lang });
    if (ans) {
      const reply = { hi: "", te: "", en: "", [lang]: ans.text };
      return NextResponse.json({ state: "answer", parsed: { intent: "question" }, reply, source: "llm", tools: ans.tools });
    }
  }

  if (out.state === "balance") {
    const summary = summarise(db, worker.id);
    return NextResponse.json({ ...out, summary, reply: balanceMessage(summary, out.parsed.contractorId) });
  }
  return NextResponse.json(out);
}
