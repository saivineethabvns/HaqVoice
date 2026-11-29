"use client";

import { useEffect, useRef, useState } from "react";
import { EntryRow, inr } from "./components";
import { LANGS, MSG, UI } from "../lib/messages";
import { useLang } from "./lang";

// ---------- speech helpers (browser Web Speech API) ----------

function getRecognition() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Listen once. Resolves { text, confidence, alternatives }. `onInterim` receives the live transcript.
 * confidence is 0 when the browser did not report one (never treat 0 as "unsure").
 */
function listenOnce(lang, onInterim) {
  return new Promise((resolve, reject) => {
    const SR = getRecognition();
    if (!SR) return reject(new Error("unsupported"));
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true; // short words like "haan" often arrive only as interim results
    rec.maxAlternatives = 3; // lets us notice "800" vs "1800"
    let text = "";
    let confidence = 0;
    let alternatives = [];
    rec.onresult = (e) => {
      text = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      onInterim?.(text);
      const last = e.results[e.results.length - 1];
      if (last.isFinal && e.results.length === 1) {
        confidence = last[0].confidence || 0;
        alternatives = Array.from(last).map((a) => a.transcript);
      }
    };
    rec.onerror = (e) => (e.error === "no-speech" || e.error === "aborted" ? resolve({ text, confidence, alternatives }) : reject(new Error(e.error || "speech-error")));
    rec.onend = () => resolve({ text, confidence, alternatives });
    try { rec.start(); } catch (err) { reject(err); }
  });
}

// True when we know the browser has NO voice for this language (an empty list means "not loaded yet").
function missingVoice(lang) {
  if (typeof window === "undefined" || !window.speechSynthesis) return true;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return false;
  const prefix = lang.split("-")[0].toLowerCase();
  return !voices.some((v) => v.lang.toLowerCase().startsWith(prefix));
}

function speak(text, lang) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis || missingVoice(lang)) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.9;
    // Chrome sometimes never fires onend, so never wait longer than the text could take.
    const safety = setTimeout(resolve, 2500 + text.length * 120);
    const done = () => { clearTimeout(safety); resolve(); };
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The worker's own date, so "aaj" is right whatever the server's timezone is.
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, ok: res.ok, data: await res.json().catch(() => ({})) };
}

export default function WorkerPage() {
  const { lang, setLang, t } = useLang();
  const recog = LANGS[lang].recog;
  const ui = UI[lang];

  const [workers, setWorkers] = useState([]);
  const [workerId, setWorkerId] = useState(null);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [phase, setPhase] = useState("idle"); // idle | listening | thinking | confirming
  const [stage, setStageState] = useState("idle"); // idle | ask | confirm | share
  const [heard, setHeard] = useState("");
  const [live, setLive] = useState("");
  const [reply, setReply] = useState(null);
  const [typed, setTyped] = useState("");
  const [voiceOk, setVoiceOk] = useState(true);
  const [error, setError] = useState("");
  const [listeningAns, setListeningAns] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const [viaAi, setViaAi] = useState(false);
  const [share, setShare] = useState(null); // { entryId, contractorName, link?: { path, expiresAt }, copied }

  // Refs hold the conversation state so the async voice loop always sees the latest values.
  const stageRef = useRef("idle");
  const draftRef = useRef(null);
  const hintRef = useRef(null);
  const sourceRef = useRef({ text: "", source: "voice" });
  const shareRef = useRef(null);
  const langRef = useRef({ lang, recog });
  langRef.current = { lang, recog };

  const setStage = (s) => { stageRef.current = s; setStageState(s); };
  const setDraft = (d) => { draftRef.current = d; };
  const setShareBoth = (s) => { shareRef.current = s; setShare(s); };

  useEffect(() => {
    setVoiceOk(!!getRecognition());
    fetch("/api/people").then((r) => r.json()).then((d) => {
      setWorkers(d.workers);
      setWorkerId(d.workers[0]?.id ?? null);
    });
  }, []);

  // Warn (once voices have loaded) when the browser can't speak the chosen language.
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const check = () => setNoVoice(missingVoice(recog));
    check();
    window.speechSynthesis.addEventListener?.("voiceschanged", check);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", check);
  }, [recog]);

  // A reply on screen is in the old language; clear it when the language changes.
  useEffect(() => { setReply(null); }, [lang]);

  async function refresh(id = workerId) {
    if (!id) return;
    const d = await fetch(`/api/entries?workerId=${id}`).then((r) => r.json());
    setEntries(d.entries);
    setSummary(d.summary);
  }
  useEffect(() => { refresh(workerId); }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function say(msg) {
    const { lang: l, recog: r } = langRef.current;
    setReply(msg);
    await speak(msg[l], r);
  }

  function resetConversation() {
    setStage("idle");
    setDraft(null);
    hintRef.current = null;
    setLive("");
  }

  // After a spoken question: listen for the answer (up to 3 tries) and feed it back in.
  async function answerLoop() {
    await sleep(400); // let the speaker tail die so the mic doesn't hear itself
    for (let attempt = 0; attempt < 3 && stageRef.current !== "idle"; attempt++) {
      try {
        setListeningAns(true);
        const r = await listenOnce(langRef.current.recog, setLive);
        setListeningAns(false);
        setLive("");
        if (stageRef.current === "idle") return;
        if (!r.text.trim()) continue; // heard nothing, listen again
        if (r.confidence > 0 && r.confidence < 0.4) {
          await say(MSG.unclear); // keep the conversation state, just ask again
          await sleep(300);
          continue;
        }
        await process(r.text, "voice", r.alternatives);
        return;
      } catch {
        break; // mic failed: the buttons and the typed box still work
      }
    }
    setListeningAns(false);
  }

  function finish() {
    setPhase(stageRef.current === "confirm" ? "confirming" : "idle");
  }

  // Everything the worker says or types goes through here, whatever the current question is.
  async function process(text, source, alternatives = []) {
    setError("");
    setHeard(text);
    if (!text.trim()) {
      setPhase("idle");
      await say(MSG.nothingHeard);
      return;
    }
    setPhase("thinking");
    const today = todayStr();
    const stageNow = stageRef.current;

    try {
      if (stageNow === "confirm") {
        const { data } = await post("/api/parse", { mode: "answer", text, parsed: draftRef.current, today });
        if (data.answer === "yes") return await save();
        if (data.answer === "no") {
          resetConversation();
          setPhase("idle");
          await say(MSG.cancelled);
          return;
        }
        if (data.answer === "corrected") setDraft(data.parsed); // "nahi, 900 rupaye": read it back again
        finish();
        await say(data.reply);
        if (source === "voice" && voiceOk) await answerLoop();
        return;
      }

      if (stageNow === "share") {
        const { data } = await post("/api/parse", { mode: "yesno", text });
        if (data.answer === "yes") return await makeLink();
        if (data.answer === "no") return await declineLink();
        finish();
        await say(MSG.sayYesNo);
        if (source === "voice" && voiceOk) await answerLoop();
        return;
      }

      // idle or "ask": a new sentence, or the answer to a follow-up question.
      if (stageNow === "idle") sourceRef.current = { text, source };
      setViaAi(false);
      const { data } = await post("/api/parse", {
        text, alternatives, workerId, today,
        hint: hintRef.current ?? undefined,
        draft: stageNow === "ask" ? draftRef.current : undefined,
      });

      setViaAi(data.source === "llm");
      if (data.state === "balance") {
        resetConversation();
        if (data.summary) setSummary(data.summary);
        setPhase("idle");
        await say(data.reply);
        return;
      }
      if (data.state === "ask" || data.state === "confirm") {
        hintRef.current = null;
        setDraft(data.parsed);
        setStage(data.state);
        finish();
        await say(data.reply);
        if (source === "voice" && voiceOk) await answerLoop();
        return;
      }
      // unknown
      finish();
      await say(data.reply);
    } catch {
      setPhase("idle");
      setError(t.voiceFailed);
    }
  }

  async function save() {
    const p = draftRef.current;
    const { text, source } = sourceRef.current;
    const res = await post("/api/entries", {
      workerId, contractorId: p.contractorId, kind: p.intent, date: p.date, days: p.days, hours: p.hours,
      rate: p.rate, amount: p.amount, isAdvance: p.isAdvance, transcript: text, source,
    });
    if (res.status === 409) {
      resetConversation();
      setPhase("idle");
      await say(MSG.duplicate);
      return;
    }
    if (!res.ok) {
      resetConversation();
      setPhase("idle");
      setError(t.saveFail);
      return;
    }
    await refresh();
    await say(MSG.saved);

    // Work entries: offer to send the contractor a confirmation link (only with the worker's consent).
    if (p.intent === "work") {
      setShareBoth({ entryId: res.data.id, contractorName: p.contractorName, link: null, copied: false });
      setDraft(null);
      setStage("share");
      setPhase("idle");
      await say(MSG.askShare(p.contractorName));
      if (source === "voice" && voiceOk) await answerLoop();
      return;
    }
    resetConversation();
    setPhase("idle");
  }

  async function makeLink() {
    const s = shareRef.current;
    const res = await post(`/api/entries/${s.entryId}/link`, {});
    resetConversation();
    setPhase("idle");
    if (!res.ok) { setError(t.updateFail); return; }
    setShareBoth({ ...s, link: { path: res.data.path, expiresAt: res.data.expiresAt }, copied: false });
    await say(MSG.linkReady);
  }

  async function declineLink() {
    setShareBoth(null);
    resetConversation();
    setPhase("idle");
    await say(MSG.noLink);
  }

  // ---------- user actions ----------

  async function onMic(hint = null) {
    if (phase !== "idle" && phase !== "confirming") return;
    setError("");
    if (stageRef.current === "idle") { setReply(null); hintRef.current = hint; }
    setPhase("listening");
    try {
      const r = await listenOnce(recog, setLive);
      setLive("");
      if (r.confidence > 0 && r.confidence < 0.4 && r.text.trim()) {
        finish();
        await say(MSG.unclear);
        return;
      }
      await process(r.text, "voice", r.alternatives);
    } catch (e) {
      setLive("");
      finish();
      setError(e.message === "not-allowed" ? t.micDenied : t.voiceFailed);
    }
  }

  // The three big buttons: say what we expect, then listen.
  async function startAction(kind) {
    if (phase !== "idle") return;
    setError("");
    resetConversation();
    setShareBoth(null);
    setReply(null);
    hintRef.current = kind;
    const msg = kind === "work" ? MSG.promptWork : kind === "payment" ? MSG.promptPayment : MSG.promptBalance;
    if (!voiceOk) { setReply(msg); return; } // typed users read the prompt and type below
    setPhase("thinking");
    await say(msg);
    await onMic(kind);
  }

  async function resolveButton(yes) {
    if (stageRef.current === "confirm") {
      if (yes) { setPhase("thinking"); await save(); }
      else { resetConversation(); setPhase("idle"); await say(MSG.cancelled); }
    } else if (stageRef.current === "share") {
      if (yes) await makeLink(); else await declineLink();
    }
  }

  async function onTyped(e) {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    await process(text, "typed");
  }

  const worker = workers.find((w) => w.id === workerId);

  function waUrl(path) {
    const full = `${window.location.origin}${path}`;
    return `https://wa.me/?text=${encodeURIComponent(`${t.waText(worker?.name ?? "")} ${full}`)}`;
  }
  async function copyLink(path) {
    const full = `${window.location.origin}${path}`;
    try { await navigator.clipboard.writeText(full); } catch { window.prompt("Copy this link", full); }
    setShareBoth({ ...shareRef.current, copied: true });
  }

  const busy = phase === "thinking";
  const asking = stage === "confirm" || stage === "share";

  return (
    <div className="stack">
      <div className="hero">
        <h1>{ui.heroTitle[0]}<em>{ui.heroTitle[1]}</em>{ui.heroTitle[2]}</h1>
        <p>{ui.heroSub}</p>
        {noVoice ? <p className="muted">{t.noVoice(LANGS[lang].label)}</p> : null}
      </div>

      <section className="card">
        <div className="who">
          <div className="avatar" aria-hidden="true">{(worker?.name ?? "?").slice(0, 1)}</div>
          <label className="field">
            {t.whoSpeaking}
            <select
              value={workerId ?? ""}
              onChange={(e) => {
                const w = workers.find((x) => x.id === Number(e.target.value));
                setWorkerId(w.id);
                resetConversation();
                setShareBoth(null);
                setPhase("idle");
                setReply(null);
                setHeard("");
                if (w.language) setLang(w.language); // each demo user speaks their own language
              }}
            >
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name} · {LANGS[w.language]?.label} (₹{w.dailyRate}/{t.perDay})</option>)}
            </select>
          </label>
          <button type="button" className="ghost" onClick={() => say(MSG.greeting(worker?.name ?? ""))} disabled={busy} title={t.hearInstructions} aria-label={t.hearInstructions}>🔊</button>
        </div>
      </section>

      <section className="card center">
        <div className="big-actions">
          <button type="button" className="big work" onClick={() => startAction("work")} disabled={phase !== "idle"}>🔨 {ui.actions.work}</button>
          <button type="button" className="big pay" onClick={() => startAction("payment")} disabled={phase !== "idle"}>💰 {ui.actions.payment}</button>
          <button type="button" className="big bal" onClick={() => startAction("balance")} disabled={phase !== "idle"}>📒 {ui.actions.balance}</button>
        </div>

        <div className={`mic-wrap ${phase}`}>
          <span className="ring" /><span className="ring" />
          <button className={`mic ${phase}`} onClick={() => onMic(null)} disabled={!voiceOk || (phase !== "idle" && phase !== "confirming") || listeningAns} aria-label="Speak">
            <span className="icon">{phase === "thinking" ? "⏳" : phase === "confirming" ? "✔" : "🎤"}</span>
            <span className="lbl">{ui.mic[phase]}</span>
          </button>
        </div>

        {live ? <div className="live" aria-live="polite">🎤 {live}</div> : null}

        {voiceOk ? (
          <div className="chips">{ui.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>
        ) : (
          <p className="muted">{t.voiceUnsupported}</p>
        )}

        {heard && !live ? <p className="heard">{t.heard}: “{heard}”</p> : null}
        {reply ? <div className="reply">{viaAi ? <div className="ai-badge">✨ {t.aiNote}</div> : null}<div className="hi">{reply[lang]}</div>{lang !== "en" ? <div className="en">{reply.en}</div> : null}</div> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        {listeningAns ? <p className="listening-note">{ui.listenYn}</p> : null}

        {asking ? (
          <div className="yn">
            <button className="yes" onClick={() => resolveButton(true)} disabled={busy}>{stage === "share" ? t.shareYes : ui.yes}</button>
            <button className="no" onClick={() => resolveButton(false)} disabled={busy}>{stage === "share" ? t.shareNo : ui.no}</button>
          </div>
        ) : null}

        {share?.link ? (
          <div className="share">
            <h3>{t.shareTitle}</h3>
            <p className="muted">{t.shareHelp(share.contractorName)}</p>
            <div className="share-buttons">
              <a className="wa" href={waUrl(share.link.path)} target="_blank" rel="noreferrer">{t.whatsapp}</a>
              <button type="button" onClick={() => copyLink(share.link.path)}>{share.copied ? `✔ ${t.copied}` : t.copyLink}</button>
              <button type="button" className="ghost-dark" onClick={() => setShareBoth(null)}>{t.done}</button>
            </div>
            <p className="muted">{t.linkUntil}: {new Date(share.link.expiresAt).toLocaleDateString()}</p>
          </div>
        ) : null}

        <form onSubmit={onTyped} className="typed">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={asking || stage === "ask" ? t.answerHint : ui.placeholder} aria-label="Type" disabled={busy} />
          <button type="submit" disabled={busy}>{t.send}</button>
        </form>
      </section>

      {summary ? (
        <section className="card">
          <h2>{t.balanceTitle} · {worker?.name}</h2>
          <div className={`balance ${summary.confirmed.balance < 0 ? "negative" : ""}`}>
            <span className="label">{summary.confirmed.balance < 0 ? t.taken : t.owed}</span>
            <span className="amt">{inr(Math.abs(summary.confirmed.balance))}</span>
          </div>
          <div className="stats">
            <div className="stat"><span className="label">{t.earned}</span><strong>{inr(summary.confirmed.earned)}</strong></div>
            <div className="stat"><span className="label">{t.received}</span><strong>{inr(summary.confirmed.paid)}</strong></div>
          </div>

          {summary.byContractor.length > 0 ? (
            <div className="by-contractor">
              <h3>{t.byContractor}</h3>
              {summary.byContractor.map((c) => (
                <div key={c.contractorId} className="bc-row">
                  <div>
                    <strong>{c.name}</strong>
                    {c.pending.count > 0 || c.disputed.count > 0 ? (
                      <div className="muted small">
                        {c.pending.count > 0 ? `${t.unconfirmed}: ${c.pending.count}` : ""}
                        {c.pending.count > 0 && c.disputed.count > 0 ? " · " : ""}
                        {c.disputed.count > 0 ? `${t.disputedWord}: ${c.disputed.count}` : ""}
                      </div>
                    ) : null}
                  </div>
                  <div className={`amount ${c.confirmed.balance < 0 ? "payment" : "work"}`}>{inr(c.confirmed.balance)}</div>
                </div>
              ))}
            </div>
          ) : null}

          {summary.pending.count > 0 ? <div className="note">⏳ {t.pendingNote(summary.pending.count, inr(summary.ifAllPendingAccepted))}</div> : null}
          {summary.disputed.count > 0 ? <div className="note">⚠ {t.disputedNote(summary.disputed.count)}</div> : null}
        </section>
      ) : null}

      <section className="card">
        <h2>{t.yourEntries} <span className="count">{entries.length}</span></h2>
        <ul className="entries">
          {entries.map((e) => <EntryRow key={e.id} entry={e} />)}
          {entries.length === 0 ? <li className="empty">{t.noEntries}</li> : null}
        </ul>
      </section>
    </div>
  );
}
