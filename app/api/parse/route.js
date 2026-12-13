import { NextResponse } from "next/server";
import { parseYesNo } from "@/lib/parser";
import { understand, answerConfirm, stateFor } from "@/lib/dialog";
import { interpretWithLlm } from "@/lib/llm";
import { navigateWithLlm } from "@/lib/navllm";
import { askLedger } from "@/lib/assistant";
import { llmEnabled } from "@/lib/llm";
import { buildInsights } from "@/lib/insights";
import { isQuestion, answerLocal } from "@/lib/localqa";
import { balanceMessage } from "@/lib/messages";
import { getDb } from "@/lib/db";
import { sessionWorkerId } from "@/lib/session";
import { listContractors, summarise, listEntries } from "@/lib/ledger";

export const dynamic = "force-dynamic";

const AI_DOWN = {
  hi: "मेरा AI सहायक अभी उपलब्ध नहीं है। आप पूछ सकते हैं: इस हफ़्ते कितना कमाया, किस ठेकेदार पर ध्यान रखूँ, या काम और भुगतान बोलकर दर्ज कीजिए।",
  te: "నా AI సహాయకుడు ప్రస్తుతం అందుబాటులో లేడు. మీరు అడగవచ్చు: ఈ వారం ఎంత సంపాదించాను, ఏ కాంట్రాక్టర్‌పై జాగ్రత్త, లేదా పని, చెల్లింపు చెప్పి నమోదు చేయండి.",
  en: "My AI helper is not available right now. You can ask: how much I earned this week, which contractor to watch, or record work and payments by speaking.",
};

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

  const history = Array.isArray(body.history) ? body.history : [];
  const lang = ["hi", "te", "en"].includes(body.lang) ? body.lang : "en";
  // A question (not a wage sentence): answer the common ones straight from the worker's own analysis, with no AI.
  const question = !body.draft && isQuestion(text);
  // With an AI key set, any question goes to the assistant first; it reads the worker's own data with tools.
  let triedAi = false;
  if (question && llmEnabled()) {
    triedAi = true;
    let aiError = null;
    const ans = await askLedger({ db, workerId: worker.id, question: text, lang, history }, { onError: (e) => { aiError = e; } });
    if (ans) return NextResponse.json({ state: "answer", parsed: { intent: "question" }, reply: { hi: "", te: "", en: "", [lang]: ans.text }, source: "llm", tools: ans.tools });
    if (aiError) console.warn(`[assistant] AI unavailable: ${aiError}`);
  }
  if (question) {
    const w = db.prepare("SELECT name, daily_rate AS dailyRate FROM workers WHERE id = ?").get(worker.id);
    const insights = buildInsights(listEntries(db, { workerId: worker.id }), new Date(), { dailyRate: w.dailyRate });
    const local = answerLocal({ text, insights, name: w.name.split(" ")[0] });
    if (local) return NextResponse.json({ state: "answer", parsed: { intent: "question" }, reply: local, source: "local" });
  }

  const alternatives = Array.isArray(body.alternatives) ? body.alternatives.slice(0, 5).map((a) => String(a).slice(0, 400)) : [];
  const hint = ["work", "payment", "balance"].includes(body.hint) ? body.hint : undefined;
  let out = understand({ text, alternatives, draft: body.draft, contractors, today, hint });
  out.source = "rules";
  // "main kaise kaam kar raha hoon" contains "kaam" but is a question, not a work entry: never ask "which contractor?" for it.
  if (question && out.state === "ask") out = stateFor({ intent: "unknown", date: today, missing: [], notes: [] }, today);

  // Optional AI fallback: only for a NEW sentence the rules could not understand, and only if a key is configured.
  // It extracts facts; the same checks, the read-back and the worker's "yes" still apply before anything is saved.
  if (out.state === "unknown" && !body.draft) {
    // At the same time, ask whether this is a command to move around the app ("take me to what was approved").
    const [llm, nav] = await Promise.all([interpretWithLlm({ text, contractors, hint, today }), llmEnabled() ? navigateWithLlm(text) : null]);
    if (nav) return NextResponse.json({ state: "nav", nav, parsed: { intent: "navigate" }, source: "llm" });
    if (llm) out = { ...stateFor(llm, today), source: "llm" };
  }

  // Still not a record or a balance check? It may be a free-form question about the worker's own records.
  // The assistant uses read-only tools and its answer is checked against the data (see lib/assistant.js).
  // A "balance" guess is also tried with the assistant first when the text reads like a question (e.g. "how many days did I work
  // this month?" must not get the generic balance reply).
  if ((out.state === "unknown" || (out.state === "balance" && text.includes("?") && !triedAi)) && !body.draft && llmEnabled()) {
    let aiError = null;
    const ans = await askLedger({ db, workerId: worker.id, question: text, lang, history }, { onError: (e) => { aiError = e; } });
    if (ans) {
      const reply = { hi: "", te: "", en: "", [lang]: ans.text };
      return NextResponse.json({ state: "answer", parsed: { intent: "question" }, reply, source: "llm", tools: ans.tools });
    }
    // Say the real reason instead of a vague "I didn't understand" when the AI helper itself is the problem.
    if (aiError) {
      console.warn(`[assistant] AI unavailable: ${aiError}`);
      out = { ...out, aiError, reply: AI_DOWN };
    }
  }

  if (out.state === "balance") {
    const summary = summarise(db, worker.id);
    return NextResponse.json({ ...out, summary, reply: balanceMessage(summary, out.parsed.contractorId) });
  }
  return NextResponse.json(out);
}
