"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGS } from "../../lib/messages";
import { LOGIN_MSG } from "../../lib/nav";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { speak, listenOnce, voiceSupported } from "../speech";
import { spokenPin } from "../../lib/voicelogin";
import { WorkerIcon, BriefcaseIcon, MicIcon } from "../icons";

export default function SignupPage() {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const { role: sessionRole, register, authReady } = useWorker();
  const [role, setRole] = useState("worker");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [site, setSite] = useState("");
  const [pin, setPin] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (authReady && sessionRole) router.replace(sessionRole === "contractor" ? "/contractor" : "/"); }, [authReady, sessionRole, router]);

  function fail(msg) {
    setError(msg);
    speak(msg, LANGS[lang].recog);
  }

  // Say the 4-digit PIN instead of typing it.
  async function sayPin() {
    const recog = LANGS[lang].recog;
    await speak(t.pinAsk, recog);
    const r = await listenOnce(recog, () => {}).catch(() => null);
    const p = spokenPin(r?.text ?? "");
    if (p) { setPin(p); speak(t.pinSet, recog); } else fail(t.errPin);
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) return fail(t.errName);
    if (phone.replace(/\D/g, "").length < 10) return fail(t.errPhone);
    if (pin && !/^\d{4}$/.test(pin)) return fail(t.errPin);
    if (!pin && password.length < 8) return fail(t.errPw);
    if (pin && password && password.length < 8) return fail(t.errPw);
    setBusy(true);
    const r = await register({ role, name, phone, password, pin, language: lang, site });
    if (r.ok) {
      speak(LOGIN_MSG.welcome(name.trim().split(" ")[0])[lang], LANGS[lang].recog);
      return;
    }
    setBusy(false);
    const f = r.fields ?? [];
    fail(r.error === "taken" ? t.errTaken : r.error === "network" ? t.errNet : f.includes("phone") ? t.errPhone : f.includes("pin") ? t.errPin : f.includes("password") ? t.errPw : f.includes("name") ? t.errName : t.errNet);
  }

  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="auth-head">
          <span className="logo auth-logo" aria-hidden="true"><MicIcon size={28} /></span>
          <div>
            <h1>{t.signupTitle}</h1>
            <p className="muted">{t.signupSub}</p>
          </div>
          <SpeakButton msg={LOGIN_MSG.signup} size={22} className="big" />
        </div>

        <div className="field">{t.iAm}</div>
        <div className="role-pick" role="radiogroup" aria-label={t.iAm}>
          <button type="button" role="radio" aria-checked={role === "worker"} className={role === "worker" ? "role on" : "role"} onClick={() => setRole("worker")}>
            <WorkerIcon size={30} /><strong>{t.roleWorker}</strong><small>{t.roleWorkerSub}</small>
          </button>
          <button type="button" role="radio" aria-checked={role === "contractor"} className={role === "contractor" ? "role on" : "role"} onClick={() => setRole("contractor")}>
            <BriefcaseIcon size={30} /><strong>{t.roleContractor}</strong><small>{t.roleContractorSub}</small>
          </button>
        </div>

        <label className="field">{t.fullName}<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} /></label>
        <label className="field">
          {t.mobile}
          <div className="phone-row"><span>+91</span>
            <input type="tel" inputMode="numeric" autoComplete="username" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </div>
        </label>
        {role === "contractor" ? <label className="field">{t.siteLabel}<input value={site} onChange={(e) => setSite(e.target.value)} maxLength={80} /></label> : null}
        <div className="field">{t.langLabel}</div>
        <div className="lang-pick">
          {Object.entries(LANGS).map(([code, l]) => (
            <button key={code} type="button" className={code === lang ? "lang-opt on" : "lang-opt"} onClick={() => setLang(code)} aria-pressed={code === lang}>{l.label}</button>
          ))}
        </div>
        <div className="field">
          {t.pinLabel}
          <div className="pw-row">
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="••••" />
            {voiceSupported() ? <button type="button" className="pw-toggle" onClick={sayPin}>{t.pinSay}</button> : null}
          </div>
          <small className="muted">{t.pinHint}</small>
        </div>
        <label className="field">
          {t.password}{pin ? ` (${t.optional})` : ""}
          <div className="pw-row">
            <input type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)}>{show ? t.hidePw : t.showPw}</button>
          </div>
          <small className="muted">{t.pwHint}</small>
        </label>

        {error ? <p className="error" role="alert">{error}</p> : null}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? t.signingIn : t.signupBtn}</button>
        <p className="auth-alt">{t.haveAccount} <Link href="/login">{t.loginBtn}</Link></p>
      </form>
    </div>
  );
}
