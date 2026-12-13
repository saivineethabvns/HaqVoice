"use client";

import { useEffect, useRef, useState } from "react";
import { EntryRow, inr } from "./components";
import { LANGS, MSG, UI, balanceMessage } from "../lib/messages";
import { useLang } from "./lang";
import { useWorker } from "./worker";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { speak, missingVoice, stopSpeaking, listenOnce, loadVoiceConfig, voiceSupported } from "./speech";
import { useAssist, SpeakButton } from "./assist";
import { detectNav, NAV_MSG, disputesMessage } from "../lib/nav";
import { summaryText } from "../lib/insights-text";
import { MicIcon, HammerIcon, RupeeIcon, BookIcon, SpeakerIcon, CheckIcon, CloseIcon, SendIcon, ClockIcon, AlertIcon, ShieldIcon, LinkIcon, SparkIcon, ArrowUpIcon, ArrowDownIcon, EditIcon, ChevronIcon, ListIcon, HelpIcon } from "./icons";

// ---------- speech helpers (browser Web Speech API) ----------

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

  const router = useRouter();
  const { assist } = useAssist();
  const { workerId, worker, entries, summary, setSummary, refresh, ready, logout } = useWorker();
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
  const [showAll, setShowAll] = useState(false);
  const [draftView, setDraftView] = useState(null); // the sentence being checked, shown as a card
  const [justSaved, setJustSaved] = useState(false);
  const [toast, setToast] = useState("");
  const [newId, setNewId] = useState(null);
  const [savedInfo, setSavedInfo] = useState(null);
  const [typedOpen, setTypedOpen] = useState(false);
  const typedRef = useRef(null);
  const [share, setShare] = useState(null); // { entryId, contractorName, link?: { path, expiresAt }, copied }

  // Refs hold the conversation state so the async voice loop always sees the latest values.
  const stageRef = useRef("idle");
  const draftRef = useRef(null);
  const hintRef = useRef(null);
  const chatRef = useRef([]); // last few question/answer turns, so follow-ups ("and last month?") make sense
  const sourceRef = useRef({ text: "", source: "voice" });
  const shareRef = useRef(null);
  const replyRef = useRef(null);
  const langRef = useRef({ lang, recog });
  langRef.current = { lang, recog };

  const setStage = (s) => { stageRef.current = s; setStageState(s); };
  const setDraft = (d) => { draftRef.current = d; setDraftView(d); };
  const setShareBoth = (s) => { shareRef.current = s; setShare(s); };

  useEffect(() => { loadVoiceConfig().then(() => setVoiceOk(voiceSupported())); }, []);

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

  async function say(msg) {
    const { lang: l, recog: r } = langRef.current;
    setReply(msg);
    replyRef.current = msg;
    await speak(msg[l], r);
  }

  function resetConversation() {
    setStage("idle");
    setDraft(null);
    hintRef.current = null;
    setLive("");
  }

  // A different worker means a fresh conversation.
  useEffect(() => {
    resetConversation();
    setShareBoth(null);
    setPhase("idle");
    setReply(null);
    setHeard("");
    setJustSaved(false);
  }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function runNav(nav) {
    setPhase("idle");
    const l = langRef.current.lang;
    if (nav.type === "stop") { stopSpeaking(); return; }
    if (nav.type === "logout") { await say(NAV_MSG.logout); await logout(); return; }
    if (nav.type === "repeat") { await say(replyRef.current ?? NAV_MSG.nothingToRepeat); return; }
    if (nav.type === "lang") { setLang(nav.lang); setReply(NAV_MSG.lang); await speak(NAV_MSG.lang[nav.lang], LANGS[nav.lang].recog); return; }
    if (nav.type === "disputes") {
      const dateText = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(LANGS[l].recog, { day: "numeric", month: "long" });
      router.push("/records?filter=disputed");
      await say(disputesMessage(entries, dateText));
      return;
    }
    const key = nav.type === "route" ? nav.key : nav.type === "back" ? "home" : "help";
    const href = nav.type === "route" ? nav.href : nav.type === "back" ? "/" : "/help";
    if (href !== "/") router.push(href);
    if (key === "insights") {
      // Read the weekly summary aloud, straight from the server-computed insights.
      const d = await fetch("/api/insights").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const who = worker?.name?.split(" ")[0] ?? "";
      await say(d ? { hi: summaryText(d, who, "hi"), te: summaryText(d, who, "te"), en: summaryText(d, who, "en") } : NAV_MSG.insights);
      return;
    }
    await say(NAV_MSG[key]);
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

      // Voice navigation ("show my records", "repeat", "change language to Telugu") — only between tasks.
      if (stageNow === "idle") {
        const nav = detectNav(text);
        if (nav) return await runNav(nav);
      }

      // idle or "ask": a new sentence, or the answer to a follow-up question.
      if (stageNow === "idle") sourceRef.current = { text, source };
      setViaAi(false);
      const { data } = await post("/api/parse", {
        text, alternatives, workerId, today, lang: langRef.current.lang,
        hint: hintRef.current ?? undefined,
        history: chatRef.current,
        draft: stageNow === "ask" ? draftRef.current : undefined,
      });

      setViaAi(data.source === "llm");
      if (data.state === "nav") { resetConversation(); setPhase("idle"); await runNav(data.nav); return; } // a spoken command, understood by the AI
      if (data.state === "answer") { // free-form question answered by the AI assistant
        resetConversation();
        setPhase("idle");
        chatRef.current = [...chatRef.current, { role: "user", content: text }, { role: "assistant", content: data.reply?.[langRef.current.lang] || data.reply?.en || "" }].slice(-8);
        await say(data.reply);
        return;
      }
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

  // Where the worker is right now, as proof. Optional: if permission is denied or there is no fix in 8 s, the entry is saved without it.
  function getLocation() {
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
      // The browser's own timeout does not count the time the permission prompt is open, so use our own hard limit:
      // an unanswered prompt must never stop the record from being saved.
      const timer = setTimeout(() => resolve(null), 6000);
      const done = (v) => { clearTimeout(timer); resolve(v); };
      navigator.geolocation.getCurrentPosition(
        (p) => done({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        () => done(null),
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
      );
    });
  }

  async function save() {
    const p = draftRef.current;
    const { text, source } = sourceRef.current;
    const location = await getLocation();
    const res = await post("/api/entries", {
      location, workerId, contractorId: p.contractorId, kind: p.intent, date: p.date, days: p.days, hours: p.hours,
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
    setJustSaved(true);
    setSavedInfo({ contractorName: p.contractorName });
    setNewId(res.data.id);
    setToast(`${t.savedTitle} · ${location ? "📍 " + t.locSaved : t.locNone}`);
    setTimeout(() => setToast(""), 3500);
    setTimeout(() => setNewId(null), 4000);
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
    if (stageRef.current === "idle") { setReply(null); hintRef.current = hint; setJustSaved(false); }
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
    setJustSaved(false);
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


  function waUrl(path) {
    const full = `${window.location.origin}${path}`;
    return `https://wa.me/?text=${encodeURIComponent(`${t.waText(worker?.name ?? "")} ${full}`)}`;
  }
  async function copyLink(path) {
    const full = `${window.location.origin}${path}`;
    try { await navigator.clipboard.writeText(full); } catch { window.prompt("Copy this link", full); }
    setShareBoth({ ...shareRef.current, copied: true });
  }

  const step = stage === "share" || justSaved ? 2 : stage === "confirm" ? 1 : 0;
  const busy = phase === "thinking";
  const asking = stage === "confirm" || stage === "share";
  const firstName = (worker?.name ?? "").split(" ")[0];
  const isWork = draftView?.intent === "work";

  function editDetails() {
    setTypedOpen(true);
    setTimeout(() => typedRef.current?.focus(), 60);
  }

  return (
    <div className="stack">
      {toast ? <div className="toast" role="status"><CheckIcon size={18} strokeWidth={3} />{toast}</div> : null}

      <div className="page-head">
        <div>
          <h1>{firstName ? t.welcome(firstName) : " "}</h1>
          <p>{t.welcomeSub}</p>
          {noVoice ? <p className="muted">{t.noVoice(LANGS[lang].label)}</p> : null}
        </div>
        <button type="button" className="ghost" onClick={() => say(MSG.greeting(worker?.name ?? ""))} disabled={busy} title={t.hearInstructions} aria-label={t.hearInstructions}><SpeakerIcon size={22} /></button>
      </div>

      <div className="grid">
        {/* ---------- left: talk to the app ---------- */}
        <div className="col sticky">
          <section className="card center">
            <h2 className="vtitle">{t.voiceTitle}</h2>
            <p className="muted" style={{ marginTop: -6 }}>{t.voiceSub}</p>

            <ol className="steps" aria-label="Progress">
              {t.steps.map((label, i) => (
                <li key={label} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}>
                  <span className="dot">{i < step ? <CheckIcon size={14} strokeWidth={3} /> : i + 1}</span>{label}
                </li>
              ))}
            </ol>

            <div className={`mic-wrap ${phase}`}>
              <span className="ring" /><span className="ring" />
              <button className={`mic ${phase}`} onClick={() => onMic(null)} disabled={!voiceOk || (phase !== "idle" && phase !== "confirming") || listeningAns} aria-label={ui.mic.idle}>
                {phase === "listening" ? <span className="wave"><i /><i /><i /><i /><i /></span>
                  : phase === "thinking" ? <ClockIcon size={40} />
                  : phase === "confirming" ? <CheckIcon size={40} />
                  : <MicIcon size={40} />}
              </button>
              <div className="mic-label">{ui.mic[phase]}</div>
            </div>

            <div className="chat" aria-live="polite">
              {live ? <div className="bubble live"><div className="who-tag">{ui.mic.listening}</div>{live}</div> : null}
              {reply && stage !== "confirm" ? (
                <div className="bubble bot">
                  {viaAi ? <div className="ai-badge"><SparkIcon size={13} /> {t.aiNote}</div> : null}
                  <div className="hi">{reply[lang]}</div>
                  {lang !== "en" && reply.en ? <div className="en">{reply.en}</div> : null}
                </div>
              ) : null}
            </div>
            {error ? <p className="error" role="alert">{error}</p> : null}
            {listeningAns ? <p className="listening-note">{ui.listenYn}</p> : null}

            {stage === "confirm" && draftView ? (
              <div className="checkcard" role="group" aria-label={t.didIGetRight}>
                <div className="cc-title">{t.didIGetRight}</div>
                {viaAi ? <div className="ai-badge"><SparkIcon size={13} /> {t.aiNote}</div> : null}
                {heard ? <div className="cc-heard"><span>{t.heardYouSay}</span>“{heard}”</div> : null}
                <div className="cc-kind">
                  <span className={`entry-ico ${isWork ? "work" : "payment"}`}>{isWork ? <HammerIcon size={18} /> : <RupeeIcon size={18} />}</span>
                  <strong>{isWork ? t.kWork : draftView.isAdvance ? t.kAdvance : t.kPayment}</strong>
                </div>
                <dl className="cc-grid">
                  {draftView.contractorName ? <div><dt>{t.fContractor}</dt><dd>{draftView.contractorName}</dd></div> : null}
                  <div><dt>{t.fDate}</dt><dd>{draftView.date}</dd></div>
                  {isWork && draftView.hours ? <div><dt>{t.fHours}</dt><dd>{t.hoursUnit(draftView.hours)}</dd></div> : null}
                  {isWork ? <div><dt>{t.fWage}</dt><dd>{inr(draftView.rate)}</dd></div> : null}
                </dl>
                <div className="cc-total"><span>{isWork ? t.fTotal : t.fAmount}</span><strong>{inr(draftView.amount)}</strong></div>
                <button type="button" className="yes cc-main" onClick={() => resolveButton(true)} disabled={busy}><CheckIcon size={20} />{t.btnConfirm}</button>
                <div className="cc-secondary">
                  <button type="button" className="ghost-dark" onClick={() => onMic(null)} disabled={!voiceOk || busy || listeningAns}><MicIcon size={18} />{t.btnVoiceFix}</button>
                  <button type="button" className="ghost-dark" onClick={editDetails} disabled={busy}><EditIcon size={18} />{t.btnEdit}</button>
                  <button type="button" className="ghost-dark" onClick={() => reply && say(reply)} disabled={busy || !reply}><SpeakerIcon size={18} />{t.btnListen}</button>
                  <button type="button" className="ghost-dark" onClick={() => resolveButton(false)} disabled={busy}><CloseIcon size={18} />{t.btnCancel}</button>
                </div>
              </div>
            ) : null}

            {justSaved ? (
              <div className="success" role="status">
                <span className="s-ico"><CheckIcon size={22} strokeWidth={3} /></span>
                <div><strong>{t.savedTitle}</strong><div>{t.savedSub(savedInfo?.contractorName)}</div></div>
              </div>
            ) : null}

            {stage === "share" ? (
              <div className="yn">
                <button className="yes" onClick={() => resolveButton(true)} disabled={busy}><CheckIcon size={20} />{t.shareYes}</button>
                <button className="no" onClick={() => resolveButton(false)} disabled={busy}><CloseIcon size={20} />{t.shareNo}</button>
              </div>
            ) : null}

            {share?.link ? (
              <div className="share">
                <h3><LinkIcon size={18} />{t.shareTitle}</h3>
                <p className="muted">{t.shareHelp(share.contractorName)}</p>
                <div className="share-buttons">
                  <a className="wa" href={waUrl(share.link.path)} target="_blank" rel="noreferrer"><SendIcon size={18} />{t.whatsapp}</a>
                  <button type="button" onClick={() => copyLink(share.link.path)}>{share.copied ? <><CheckIcon size={18} />{t.copied}</> : t.copyLink}</button>
                  <button type="button" className="ghost-dark" onClick={() => setShareBoth(null)}>{t.done}</button>
                </div>
                <p className="muted">{t.linkUntil}: {new Date(share.link.expiresAt).toLocaleDateString()}</p>
              </div>
            ) : null}

            <div className="sect-label">{t.quickLabel}</div>
            <div className="big-actions">
              <button type="button" className="big work" onClick={() => startAction("work")} disabled={phase !== "idle"}><span className="ico"><HammerIcon size={22} /></span>{ui.actions.work}</button>
              <button type="button" className="big pay" onClick={() => startAction("payment")} disabled={phase !== "idle"}><span className="ico"><RupeeIcon size={22} /></span>{ui.actions.payment}</button>
              <button type="button" className="big bal" onClick={() => startAction("balance")} disabled={phase !== "idle"}><span className="ico"><BookIcon size={22} /></span>{ui.actions.balance}</button>
            </div>

            <div className="assist-extra">
              <Link href="/records" className="big rec"><span className="ico"><ListIcon size={26} /></span>{t.navRecords}</Link>
              <Link href="/help" className="big hlp"><span className="ico"><HelpIcon size={26} /></span>{t.navHelp}</Link>
              <button type="button" className="big rep" onClick={() => say(reply ?? MSG.greeting(worker?.name ?? ""))} disabled={busy}><span className="ico"><SpeakerIcon size={26} /></span>{t.hearInstructions}</button>
            </div>

            {voiceOk ? (
              <>
                <div className="sect-label">{t.tryLabel}</div>
                <div className="chips">{ui.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>
              </>
            ) : (
              <p className="muted">{t.voiceUnsupported}</p>
            )}

            <details className="typed-toggle" open={typedOpen || !voiceOk || asking || stage === "ask"} onToggle={(e) => setTypedOpen(e.currentTarget.open)}>
              <summary>{t.typeInstead}</summary>
              <form onSubmit={onTyped} className="typed">
                <input ref={typedRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={asking || stage === "ask" ? t.answerHint : ui.placeholder} aria-label="Type" disabled={busy} />
                <button type="submit" disabled={busy} aria-label={t.send}><SendIcon size={18} />{t.send}</button>
              </form>
              <p className="muted small wispr-hint">{t.wisprHint}</p>
            </details>
          </section>
        </div>

        {/* ---------- right: the ledger ---------- */}
        <div className="col">
          {!ready ? (
            <section aria-busy="true" aria-label="Loading">
              <div className="skeleton" style={{ height: 190, borderRadius: 20 }} />
              <div className="skeleton" style={{ height: 96, borderRadius: 16, marginTop: 20 }} />
              <div className="skeleton" style={{ height: 150, borderRadius: 16, marginTop: 20 }} />
            </section>
          ) : null}

          {summary ? (
            <>
              <div className={`wallet ${summary.confirmed.balance < 0 ? "negative" : ""}`}>
                <div className="top">
                  <span className="name">{summary.confirmed.balance < 0 ? t.taken : t.owed}</span>
                  <span className="trust"><ShieldIcon size={14} />{t.confirmedOnly}</span>
                </div>
                <span className="amt">
                  {inr(Math.abs(summary.confirmed.balance))}
                  <button type="button" className="wallet-listen" onClick={() => say(balanceMessage(summary))} disabled={busy} title={t.listenBalance} aria-label={t.listenBalance}><SpeakerIcon size={20} /></button>
                </span>
                {summary.pending.count > 0 ? (
                  <div className="wallet-if">
                    {t.ifApproved}: <strong>{inr(summary.confirmed.balance + summary.pending.earned - summary.pending.paid)}</strong>
                  </div>
                ) : null}
                <div className="pair">
                  <div><span className="k"><ArrowUpIcon size={14} />{t.earned}</span><strong>{inr(summary.confirmed.earned)}</strong></div>
                  <div><span className="k"><ArrowDownIcon size={14} />{t.received}</span><strong>{inr(summary.confirmed.paid)}</strong></div>
                </div>
              </div>

              <section className="card">
                <h2>{t.attention}</h2>
                {summary.pending.count === 0 && summary.disputed.count === 0 ? (
                  <div className="note ok"><CheckIcon size={18} />{t.allGood}</div>
                ) : null}
                {summary.pending.count > 0 ? (
                  <Link href="/records?filter=pending" className="attn pending">
                    <span className="a-ico"><ClockIcon size={20} /></span>
                    <span className="a-text"><strong>{t.attnPending(summary.pending.count)}</strong><small>{t.viewPending}</small></span>
                    <ChevronIcon size={18} />
                  </Link>
                ) : null}
                {summary.disputed.count > 0 ? (
                  <Link href="/records?filter=disputed" className="attn disputed">
                    <span className="a-ico"><AlertIcon size={20} /></span>
                    <span className="a-text"><strong>{t.attnDisputed(summary.disputed.count)}</strong><small>{t.reviewDisputed}</small></span>
                    <ChevronIcon size={18} />
                  </Link>
                ) : null}
              </section>

              {summary.byContractor.length > 0 ? (
                <section className="card">
                  <div className="h2row"><h2>{t.myContractors}</h2><Link href="/wages" className="link">{t.viewAll}</Link></div>
                  {summary.byContractor.map((c) => (
                    <div key={c.contractorId} className="bc-row">
                      <span className="cav" aria-hidden="true">{c.name.slice(0, 1)}</span>
                      <div className="bc-name">
                        <strong>{c.name}</strong>
                        <div className="muted small">{t.confirmedBalance}</div>
                      </div>
                      <div className={`amount ${c.confirmed.balance < 0 ? "payment" : "work"}`}>{inr(c.confirmed.balance)}</div>
                      <SpeakButton msg={balanceMessage(summary, c.contractorId)} />
                    </div>
                  ))}
                </section>
              ) : null}
            </>
          ) : null}

          <section className="card">
            <div className="h2row"><h2>{t.recent}</h2><Link href="/records" className="link">{t.viewAll}</Link></div>
            <ul className="entries">
              {entries.slice(0, 5).map((e) => <EntryRow key={e.id} entry={e} highlight={e.id === newId} />)}
              {ready && entries.length === 0 ? <li className="empty">{t.noEntries}</li> : null}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
