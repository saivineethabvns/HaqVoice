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
import { spokenPhone, spokenPin, spokenDigits, phoneFromDigits, readDigits, VOICE_LOGIN } from "../../lib/voicelogin";
import { MicIcon } from "../icons";
import { passkeysSupported, passkeyLogin } from "../passkey";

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
  const [canPasskey, setCanPasskey] = useState(false);
  const stopRef = useRef(false);
  const phoneRef = useRef(""); // what is in the phone box right now, so typing during voice login is picked up

  useEffect(() => { if (authReady && role) router.replace(role === "contractor" ? "/contractor" : "/"); }, [authReady, role, router]);

  useEffect(() => { passkeysSupported().then(setCanPasskey); }, []);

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
    const heard = (step) => listenOnce(recog, (txt) => {
      setVoice((v) => (v ? { ...v, heard: step === "phone" ? txt : "" } : v));
      if (step === "phone") { const d = spokenDigits(txt); if (d) { phoneRef.current = d; setPhone(d); } } // the box fills as you speak
    }).catch((e) => ({ text: "", alternatives: [], error: e?.message || "error" }));
    const hear = (step) => heard(step).then((r) => r.text);
    const end = async (msg) => { setVoice(null); if (msg) { setError(msg[lang]); await speak(msg[lang], recog); } };

    let num = null;
    let partial = ""; // digits heard so far, in case the number was said in two parts with a pause between
    for (let tries = 0; tries < 4 && !num && !stopRef.current; tries++) {
      const typed = phoneFromDigits(phoneRef.current.replace(/\D/g, "")); // a number typed into the box skips the spoken step
      if (typed && tries === 0) { num = typed; break; }
      await ask("phone", tries === 0 ? VOICE_LOGIN.askPhone : partial ? VOICE_LOGIN.moreDigits(partial.length) : VOICE_LOGIN.badPhone);
      const r = await heard("phone");
      if (stopRef.current) break;
      const typedNow = phoneFromDigits(phoneRef.current.replace(/\D/g, ""));
      if (typedNow && !spokenPhone(r.text)) { num = typedNow; break; } // typed while it was listening
      // The microphone itself failed (blocked, no device, language unsupported): say so instead of "number not understood".
      if (r.error) { setVoice(null); const m = /not-allowed|service-not-allowed|permission|denied/i.test(r.error) ? VOICE_LOGIN.micBlocked : VOICE_LOGIN.micError; await end(m); return; }
      if (!r.text.trim()) { partial = ""; await ask("phone", VOICE_LOGIN.silent); continue; } // heard nothing at all: just ask again
      // Try what was heard, then the recogniser's other guesses.
      const guesses = [r.text, ...(r.alternatives ?? [])];
      let p = null;
      for (const g of guesses) { p = spokenPhone(g) ?? phoneFromDigits(partial + spokenDigits(g)); if (p) break; }
      if (!p) { const d = spokenDigits(r.text); partial = d.length && d.length < 10 ? partial + d : ""; if (partial.length >= 10) partial = ""; continue; }
      partial = "";
      await ask("phone", VOICE_LOGIN.confirmPhone(readDigits(p)));
      if (parseYesNo(await hear("phone")) === "yes") num = p; else { phoneRef.current = ""; setPhone(""); } // a rejected number is cleared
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

  async function touchLogin() {
    setError("");
    setBusy(true);
    const r = await passkeyLogin();
    if (r.ok) {
      if (r.role === "worker") setLang(r.user.language);
      speak(LOGIN_MSG.welcome(r.user.name.split(" ")[0])[r.role === "worker" ? r.user.language : lang], LANGS[lang].recog);
      window.location.replace(r.role === "contractor" ? "/contractor" : "/");
      return;
    }
    setBusy(false);
    if (!r.cancelled) fail(t.passkeyFail);
  }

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

        {canPasskey ? (
          <button type="button" className="passkey-login" onClick={touchLogin} disabled={busy}>
            <span className="pk-icon" aria-hidden="true">☝</span>
            <span><b>{t.passkeyBtn}</b><small>{t.passkeySub}</small></span>
          </button>
        ) : null}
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
            <input type="tel" inputMode="numeric" autoComplete="username" maxLength={14} value={phone} onChange={(e) => { phoneRef.current = e.target.value; setPhone(e.target.value); }} placeholder="98765 43210" />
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
          <p>Ramesh (हिन्दी) <b>9876543210</b><br />Lakshmi (తెలుగు) <b>9812345678</b><br />Daniel (English) <b>9786543210</b><br />Contractor Raju <b>9988776655</b> · Suresh <b>9955443322</b></p>
        </details>
      </form>
    </div>
  );
}
