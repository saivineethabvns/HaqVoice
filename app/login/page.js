"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGS } from "../../lib/messages";
import { LOGIN_MSG } from "../../lib/nav";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { speak, prefetchSpeech, stopSpeaking, listenOnce, loadVoiceConfig, voiceSupported } from "../speech";
import { parseYesNo } from "../../lib/parser";
import { spokenPhone, spokenPin, spokenDigits, phoneFromDigits, readDigits, VOICE_LOGIN } from "../../lib/voicelogin";
import { MicIcon, SpeakerIcon } from "../icons";
import { FingerprintIcon, ShieldIcon, PhoneIcon } from "../icons";
import { passkeysSupported, passkeyLogin } from "../passkey";

const LOGIN_UI = {
  en: { welcome: "Welcome to HaqVoice!", chooseLang: "Choose your language", device: "Sign in with your device", deviceSub: "Use fingerprint, face unlock or screen lock", secure: "Sign in securely", useMobile: "Use mobile number", newTo: "New to HaqVoice?", register: "Register using your voice", listen: "Listen to instructions", heroTitle: "Your voice. Your work. Your wages.", heroSub: "Record your work, track your earnings and know what you are owed. Simply speak in your own language.", f1: "No reading or typing needed", f2: "Speak in your own language", f3: "Secure and private wage records" },
  hi: { welcome: "HaqVoice में आपका स्वागत है!", chooseLang: "अपनी भाषा चुनें", device: "अपने डिवाइस से साइन इन करें", deviceSub: "फिंगरप्रिंट, चेहरा या स्क्रीन लॉक इस्तेमाल करें", secure: "सुरक्षित साइन इन", useMobile: "मोबाइल नंबर इस्तेमाल करें", newTo: "HaqVoice में नए हैं?", register: "आवाज़ से रजिस्टर करें", listen: "निर्देश सुनें", heroTitle: "आपकी आवाज़। आपका काम। आपकी मज़दूरी।", heroSub: "अपना काम दर्ज करें, कमाई देखें और जानें कि आपका कितना बकाया है। बस अपनी भाषा में बोलें।", f1: "पढ़ने या टाइप करने की ज़रूरत नहीं", f2: "अपनी भाषा में बोलें", f3: "सुरक्षित और निजी मज़दूरी रिकॉर्ड" },
  te: { welcome: "HaqVoice కు స్వాగతం!", chooseLang: "మీ భాషను ఎంచుకోండి", device: "మీ పరికరంతో సైన్ ఇన్ అవ్వండి", deviceSub: "వేలిముద్ర, ముఖం లేదా స్క్రీన్ లాక్ వాడండి", secure: "సురక్షితంగా సైన్ ఇన్", useMobile: "మొబైల్ నంబర్ వాడండి", newTo: "HaqVoice కు కొత్తవారా?", register: "వాయిస్‌తో నమోదు చేసుకోండి", listen: "సూచనలు వినండి", heroTitle: "మీ వాయిస్. మీ పని. మీ వేతనం.", heroSub: "మీ పనిని నమోదు చేయండి, సంపాదన చూడండి, మీకు రావలసినది తెలుసుకోండి. మీ భాషలో మాట్లాడండి చాలు.", f1: "చదవడం, టైప్ చేయడం అవసరం లేదు", f2: "మీ భాషలో మాట్లాడండి", f3: "సురక్షితమైన, ప్రైవేట్ వేతన రికార్డులు" },
};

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
  const [formOpen, setFormOpen] = useState(false);
  const stopRef = useRef(false);
  const phoneRef = useRef(""); // what is in the phone box right now, so typing during voice login is picked up

  useEffect(() => { if (authReady && role) router.replace(role === "contractor" ? "/contractor" : "/"); }, [authReady, role, router]);

  // Load the voice-login prompts in the background so they play without a wait.
  useEffect(() => {
    prefetchSpeech([VOICE_LOGIN.askPhone, VOICE_LOGIN.askPin, VOICE_LOGIN.badPhone, VOICE_LOGIN.loggingIn, VOICE_LOGIN.silent].map((m) => m[lang]), LANGS[lang].recog);
  }, [lang]);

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
    const heard = (step, stopWhen) => listenOnce(recog, (txt) => {
      setVoice((v) => (v ? { ...v, heard: step === "phone" ? txt : "" } : v));
      if (step === "phone") { const d = spokenDigits(txt); if (d) { phoneRef.current = d; setPhone(d); } } // the box fills as you speak
    }, stopWhen).catch((e) => ({ text: "", alternatives: [], error: e?.message || "error" }));
    const yesNo = (txt) => !!parseYesNo(txt);
    const hear = (step, stopWhen) => heard(step, stopWhen).then((r) => r.text);
    const end = async (msg) => { setVoice(null); if (msg) { setError(msg[lang]); await speak(msg[lang], recog); } };

    let num = null;
    let partial = ""; // digits heard so far, in case the number was said in two parts with a pause between
    for (let tries = 0; tries < 4 && !num && !stopRef.current; tries++) {
      const typed = phoneFromDigits(phoneRef.current.replace(/\D/g, "")); // a number typed into the box skips the spoken step
      if (typed && tries === 0) { num = typed; break; }
      await ask("phone", tries === 0 ? VOICE_LOGIN.askPhone : partial ? VOICE_LOGIN.moreDigits(partial.length) : VOICE_LOGIN.badPhone);
      const r = await heard("phone", (txt) => !!spokenPhone(txt));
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
      if (parseYesNo(await hear("phone", yesNo)) === "yes") num = p; else { phoneRef.current = ""; setPhone(""); } // a rejected number is cleared
    }
    if (stopRef.current) return;
    if (!num) return end(VOICE_LOGIN.tooMany);
    setPhone(num);

    // A 4-digit PIN, said aloud (never read back), so nobody has to type or spell a password.
    let pw = "";
    for (let tries = 0; tries < 3 && !pw && !stopRef.current; tries++) {
      await ask("password", tries ? VOICE_LOGIN.noPin : VOICE_LOGIN.askPin);
      pw = spokenPin(await hear("password", (txt) => !!spokenPin(txt))) ?? "";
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

  const L = LOGIN_UI[lang];
  const showForm = formOpen || !canPasskey;
  return (
    <div className="login-shell">
      <aside className="login-hero">
        <span className="hero-mic" aria-hidden="true"><MicIcon size={30} /></span>
        <h2>{L.heroTitle}</h2>
        <p>{L.heroSub}</p>
        <div className="hero-wave" aria-hidden="true">{[30, 44, 62, 40, 78, 110, 70, 130, 82, 100, 56, 86, 42, 28, 18].map((h, i) => <i key={i} className={i > 4 && i < 10 ? "hot" : ""} style={{ height: h }} />)}</div>
        <ul>
          <li><MicIcon size={18} />{L.f1}</li>
          <li><span aria-hidden="true">A</span>{L.f2}</li>
          <li><span aria-hidden="true">✓</span>{L.f3}</li>
        </ul>
      </aside>

      <form className="login-panel" onSubmit={submit} noValidate>
        <h1>{L.welcome}</h1>
        <p className="muted center">{L.chooseLang}</p>
        <div className="lang-pick" role="group" aria-label="Language">
          {Object.entries(LANGS).map(([code, l]) => (
            <button key={code} type="button" className={code === lang ? "on" : ""} aria-pressed={code === lang} onClick={() => { setLang(code); speak(LOGIN_UI[code].welcome, LANGS[code].recog); }}>
              <SpeakerIcon size={16} /><span>{l.label}</span>
            </button>
          ))}
        </div>
        <hr />

        {canPasskey ? (
          <div className="device-login">
            <span className="fp-orb" aria-hidden="true"><span><FingerprintIcon size={44} /></span></span>
            <h3>{L.device}</h3>
            <p className="muted">{L.deviceSub}</p>
            <button type="button" className="secure-btn" onClick={touchLogin} disabled={busy}><ShieldIcon size={18} />{L.secure}</button>
          </div>
        ) : null}

        {canPasskey ? (
          <button type="button" className="mobile-toggle" aria-expanded={showForm} onClick={() => setFormOpen((v) => !v)}>
            <PhoneIcon size={16} /><span>{L.useMobile}</span><b aria-hidden="true">{showForm ? "⌃" : "›"}</b>
          </button>
        ) : null}

        {showForm ? (
          <div className="mobile-form">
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
            <button type="submit" className="auth-submit" disabled={busy}>{busy ? t.signingIn : t.loginBtn}</button>
          </div>
        ) : null}
        {error ? <p className="error" role="alert">{error}</p> : null}

        <hr />
        <p className="muted center">{L.newTo}</p>
        <Link href="/signup" className="register-voice"><MicIcon size={18} />{L.register}</Link>
        <button type="button" className="listen-instr" onClick={() => speak(LOGIN_MSG.login[lang], LANGS[lang].recog)}><SpeakerIcon size={16} />{L.listen}</button>

        <details className="demo-note">
          <summary>{t.demoPins}</summary>
          <p className="muted">PIN 1234</p>
          <p>Ramesh (हिन्दी) <b>9876543210</b><br />Lakshmi (తెలుగు) <b>9812345678</b><br />Daniel (English) <b>9786543210</b><br />Contractor Raju <b>9988776655</b> · Suresh <b>9955443322</b></p>
        </details>
      </form>
    </div>
  );
}
