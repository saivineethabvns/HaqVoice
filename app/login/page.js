"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGS } from "../../lib/messages";
import { LOGIN_MSG } from "../../lib/nav";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { speak } from "../speech";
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

  useEffect(() => { if (authReady && role) router.replace(role === "contractor" ? "/contractor" : "/"); }, [authReady, role, router]);

  async function submit(e) {
    e.preventDefault();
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

        <label className="field">
          {t.mobile}
          <div className="phone-row"><span>+91</span>
            <input type="tel" inputMode="numeric" autoComplete="username" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </div>
        </label>
        <label className="field">
          {t.password}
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
          <p>Ramesh (हिन्दी) <b>9000000001</b><br />Lakshmi (తెలుగు) <b>9000000002</b><br />Daniel (English) <b>9000000003</b><br />Contractor Raju <b>9100000001</b> · Suresh <b>9100000002</b></p>
        </details>
      </form>
    </div>
  );
}
