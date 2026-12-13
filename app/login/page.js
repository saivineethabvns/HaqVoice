"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGS } from "../../lib/messages";
import { LOGIN_MSG } from "../../lib/nav";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { speak, stopSpeaking, listenOnce, loadVoiceConfig, voiceSupported } from "../speech";
import { parseYesNo } from "../../lib/parser";
import { spokenPhone, spokenPin, readDigits, VOICE_LOGIN } from "../../lib/voicelogin";
import { MicIcon } from "../icons";

export default function LoginPage() {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const { role, login, authReady } = useWorker();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState(null); // { step: "phone" | "password", prompt, heard } while the voice login runs
  const [voiceOk, setVoiceOk] = useState(true);
  const stopRef = useRef(false);

  useEffect(() => { if (authReady && role) router.replace(role === "contractor" ? "/contractor" : "/"); }, [authReady, role, router]);

  useEffect(() => { loadVoiceConfig().then(() => setVoiceOk(voiceSupported())); return () => { stopRef.current = true; stopSpeaking(); }; }, []);

  function submit(e) {
    e.preventDefault();
    return attempt(phone, password);
  }

  async function attempt(phone, password) {
    setError("");
    if (phone.replace(/\D/g, "").length < 10) { fail(t.errPhone); return; }
    if (!password) { fail(t.errPw); return; }
    setBusy(true);
    const r = await login(phone, password);
    if (r.ok) {
      const l = r.role === "worker" ? r.user.language : lang;
      if (r.role === "worker") setLang(l);
      speak(LOGIN_MSG.welcome(r.user.name.split(" ")[0])[l], LANGS[l].recog);
      return; // the provider redirects once the session is set
    }
    setBusy(false);
    fail(r.locked ? t.errLocked : r.error === "network" ? t.errNet : r.error === "phone" ? t.errPhone : t.errLogin);
  }

  // Guided voice login: ask for the mobile number, read it back, ask for the password, then log in.
  async function voiceLogin() {
    const recog = LANGS[lang].recog;
    if (!voiceSupported()) { fail(VOICE_LOGIN.noMic[lang]); return; }
    stopRef.current = false;
    setError("");
    const ask = async (step, msg) => { setVoice({ step, prompt: msg[lang], heard: "" }); await speak(msg[lang], recog); };
    const hear = (step) => listenOnce(recog, (txt) => setVoice((v) => (v ? { ...v, heard: step === "phone" ? txt : "" } : v))).then((r) => r.text).catch(() => "");
    const end = async (msg) => { setVoice(null); if (msg) { setError(msg[lang]); await speak(msg[lang], recog); } };

    let num = null;
    for (let tries = 0; tries < 3 && !num && !stopRef.current; tries++) {
      await ask("phone", tries ? VOICE_LOGIN.badPhone : VOICE_LOGIN.askPhone);
      const p = spokenPhone(await hear("phone"));
      if (!p || stopRef.current) continue;
      await ask("phone", VOICE_LOGIN.confirmPhone(readDigits(p)));
      if (parseYesNo(await hear("phone")) === "yes") num = p;
    }
    if (stopRef.current) return;
    if (!num) return end(VOICE_LOGIN.tooMany);
    setPhone(num);

    // A 4-digit PIN, said aloud (never read back), so nobody has to type or spell a password.
    let pw = "";
    for (let tries = 0; tries < 3 && !pw && !stopRef.current; tries++) {
      await ask("password", tries ? VOICE_LOGIN.noPin : VOICE_LOGIN.askPin);
      pw = spokenPin(await hear("password")) ?? "";
    }
    if (stopRef.current) return;
    if (!pw) return end(VOICE_LOGIN.tooMany);
    setPassword(pw);
    setVoice(null);
    speak(VOICE_LOGIN.loggingIn[lang], recog);
    await attempt(num, pw);
  }
  function cancelVoice() { stopRef.current = true; stopSpeaking(); setVoice(null); }

  function fail(msg) {
    setError(msg);
    speak(msg, LANGS[lang].recog);
  }

  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="auth-head">
          <span className="logo auth-logo" aria-hidden="true"><MicIcon size={28} /></span>
          <div>
            <h1>{t.loginTitle}</h1>
            <p className="muted">{t.loginSub}</p>
          </div>
          <SpeakButton msg={LOGIN_MSG.login} size={22} className="big" />
        </div>

        {voiceOk ? (
          <button type="button" className="voice-login" onClick={voiceLogin} disabled={!!voice || busy}>
            <MicIcon size={22} /><span>{t.voiceLogin}</span>
          </button>
        ) : null}
        {voice ? (
          <div className="voice-panel" role="status" aria-live="polite">
            <div className="vp-dot" aria-hidden="true" />
            <div className="vp-body">
              <strong>{voice.prompt}</strong>
              {voice.heard ? <span className="muted">“{voice.heard}”</span> : null}
            </div>
            <button type="button" className="vp-cancel" onClick={cancelVoice}>{t.btnCancel}</button>
          </div>
        ) : null}

        <label className="field">
          {t.mobile}
          <div className="phone-row"><span>+91</span>
            <input type="tel" inputMode="numeric" autoComplete="username" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </div>
        </label>
        <label className="field">
          {t.passwordOrPin}
          <div className="pw-row">
            <input type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)}>{show ? t.hidePw : t.showPw}</button>
          </div>
        </label>

        {error ? <p className="error" role="alert">{error}</p> : null}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? t.signingIn : t.loginBtn}</button>
        <p className="auth-alt">{t.noAccount} <Link href="/signup">{t.createAccount}</Link></p>

        <details className="demo-note">
          <summary>{t.demoPins}</summary>
          <p className="muted">PIN 1234</p>
          <p>Ramesh (हिन्दी) <b>9000000001</b><br />Lakshmi (తెలుగు) <b>9000000002</b><br />Daniel (English) <b>9000000003</b><br />Contractor Raju <b>9100000001</b> · Suresh <b>9100000002</b></p>
        </details>
      </form>
    </div>
  );
}
