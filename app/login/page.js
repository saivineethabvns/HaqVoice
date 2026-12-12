"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LANGS } from "../../lib/messages";
import { LOGIN_MSG } from "../../lib/nav";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { speak } from "../speech";
import { BackspaceIcon, SpeakerIcon, CheckIcon } from "../icons";

const COLORS = ["#E87B06", "#087C57", "#3b5bdb", "#8a3ffc"];

export default function LoginPage() {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const { workers, worker, login, authReady } = useWorker();
  const [picked, setPicked] = useState(null);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const recog = LANGS[lang].recog;
  const say = (m) => speak(m[lang], recog);
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => { if (authReady && worker) router.replace("/"); }, [authReady, worker, router]);

  function pickWorker(w) {
    setPicked(w);
    setPin("");
    setMsg("");
    say(LOGIN_MSG.enterPin(w.name.split(" ")[0]));
  }

  async function press(d) {
    if (busy || pin.length >= 4) return;
    navigator.vibrate?.(15);
    speak(d, recog);
    const next = pin + d;
    setPin(next);
    if (next.length < 4) return;
    setBusy(true);
    const r = await login(picked.id, next);
    if (r.ok) {
      setLang(r.worker.language);
      speak(LOGIN_MSG.welcome(r.worker.name.split(" ")[0])[r.worker.language], LANGS[r.worker.language].recog);
      router.replace("/");
      return;
    }
    setShake(true);
    setTimeout(() => setShake(false), 500);
    setPin("");
    setMsg(r.locked ? t.pinLocked : t.pinWrong);
    speak((r.locked ? LOGIN_MSG.locked : LOGIN_MSG.wrong)[langRef.current], recog);
    setBusy(false);
  }

  return (
    <div className="stack login">
      <div className="page-head">
        <div>
          <h1>{picked ? t.pinTitle : t.loginTitle}</h1>
          <p>{picked ? t.pinSub : t.loginSub}</p>
        </div>
        <button type="button" className="ghost pulse" onClick={() => say(picked ? LOGIN_MSG.enterPin(picked.name.split(" ")[0]) : LOGIN_MSG.pickWorker)} title={t.hearInstructions} aria-label={t.hearInstructions}>
          <SpeakerIcon size={26} />
        </button>
      </div>

      {!picked ? (
        <section className="login-tiles" aria-label={t.loginTitle}>
          {workers.map((w, i) => (
            <div key={w.id} className="login-tile">
              <button type="button" className="lt-main" onClick={() => pickWorker(w)}>
                <span className="lt-avatar" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true">{w.name.slice(0, 1)}</span>
                <strong>{w.name}</strong>
                <small>{LANGS[w.language].label}</small>
              </button>
              <SpeakButton msg={w.name} size={22} className="big" />
            </div>
          ))}
        </section>
      ) : (
        <section className="card center pin-card">
          <div className="lt-avatar sm" style={{ background: COLORS[workers.findIndex((w) => w.id === picked.id) % COLORS.length] }} aria-hidden="true">{picked.name.slice(0, 1)}</div>
          <strong className="pin-name">{picked.name}</strong>
          <div className={`pin-dots ${shake ? "shake" : ""}`} role="img" aria-label={`${pin.length} / 4`}>
            {[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? "on" : ""} />)}
          </div>
          {msg ? <p className="error" role="alert">{msg}</p> : <p className="muted">&nbsp;</p>}
          <div className="keypad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} type="button" onClick={() => press(d)} disabled={busy}>{d}</button>)}
            <button type="button" className="k-alt" onClick={() => { setPicked(null); setPin(""); setMsg(""); }} aria-label={t.back}>←</button>
            <button type="button" onClick={() => press("0")} disabled={busy}>0</button>
            <button type="button" className="k-alt" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete" disabled={busy}><BackspaceIcon size={26} /></button>
          </div>
        </section>
      )}

      <details className="card demo-note">
        <summary>{t.demoPins}</summary>
        <p>Ramesh <b>1111</b> · Lakshmi <b>2222</b> · Daniel <b>3333</b></p>
      </details>
    </div>
  );
}
