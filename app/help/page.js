"use client";

import { useLang } from "../lang";
import { LANGS } from "../../lib/messages";
import { SpeakerIcon, ShieldIcon } from "../icons";

export default function HelpPage() {
  const { t, lang } = useLang();

  function listen() {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t.helpSteps.join(" "));
    u.lang = LANGS[lang].recog;
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t.helpTitle}</h1>
          <p>{t.helpSub}</p>
        </div>
        <button type="button" onClick={listen}><SpeakerIcon size={20} />{t.helpListen}</button>
      </div>
      <div className="grid">
        <section className="card">
          <ol className="help-steps">
            {t.helpSteps.map((s, i) => (
              <li key={i}><span className="dot">{i + 1}</span><span>{s}</span></li>
            ))}
          </ol>
        </section>
        <div className="col">
          <section className="card">
            <h2>{t.helpTipsTitle}</h2>
            <ul className="help-tips">{t.helpTips.map((s) => <li key={s}>{s}</li>)}</ul>
          </section>
          <section className="card">
            <h2><ShieldIcon size={20} />{t.confirmedOnly}</h2>
            <p className="muted">{t.cpSilence}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
