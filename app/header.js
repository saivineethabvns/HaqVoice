"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LANGS } from "../lib/messages";
import { useLang } from "./lang";
import { useWorker } from "./worker";
import { useAssist } from "./assist";
import { MSG } from "../lib/messages";
import { LOGIN_MSG } from "../lib/nav";
import { passkeysSupported, passkeyRegister } from "./passkey";
import { useTapToHear } from "./voicenav";
import { speak, loadVoiceConfig, voiceEngine } from "./speech";
import { LogoutIcon, SpeakerIcon, MicIcon, HomeIcon, ListIcon, WalletIcon, ChartIcon, HelpIcon, BriefcaseIcon } from "./icons";

function useNav() {
  const { t } = useLang();
  const { role } = useWorker();
  if (role === "contractor") return [{ href: "/contractor", label: t.navContractor, Icon: BriefcaseIcon }];
  return [
    { href: "/", label: t.navHome, Icon: HomeIcon },
    { href: "/records", label: t.navRecords, Icon: ListIcon },
    { href: "/wages", label: t.navWages, Icon: WalletIcon },
    { href: "/insights", label: t.navInsights, Icon: ChartIcon },
    { href: "/help", label: t.navHelp, Icon: HelpIcon },
  ];
}

export function Header() {
  const path = usePathname();
  const { lang, setLang, t } = useLang();
  const { user, role, logout } = useWorker();
  const nav = useNav();
  const tapHear = useTapToHear();
  const [canPasskey, setCanPasskey] = useState(false);
  useEffect(() => {
    if (!user) return;
    passkeysSupported().then((ok) => setCanPasskey(ok && !localStorage.getItem("hv_passkey_" + role + user.id)));
  }, [user, role]);
  const { assist, setAssist } = useAssist();
  const authPage = path.startsWith("/login") || path.startsWith("/signup") || path.startsWith("/confirm");
  const showNav = !authPage && !!role;
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <span className="logo" aria-hidden="true"><MicIcon size={22} /></span>
          <span>
            <b>Haq<i>Voice</i></b>
            <small>{t.tagline}</small>
          </span>
        </Link>
        <nav className="tabs" aria-label="Main" hidden={!showNav}>
          {nav.map(({ href, label, Icon }) => (
            <Link key={href} href={href} onClick={(e) => tapHear(e, href, label)} className={(href === "/" ? path === "/" : path.startsWith(href)) ? "tab active" : "tab"}>
              <Icon size={18} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="top-controls">
          {user && !authPage ? (
            <div className="whoami">
              <span className="sw-avatar" aria-hidden="true">{user.name.slice(0, 1)}</span>
              <span className="who-name">{user.name.split(" ")[0]}</span>
              {canPasskey ? (
                <button type="button" className="logout-btn" title={t.passkeyAdd} onClick={async () => { const r = await passkeyRegister(); if (r.ok) { speak(t.passkeyAdded, LANGS[lang].recog); setCanPasskey(false); } else if (!r.cancelled) speak(t.passkeyFail, LANGS[lang].recog); }}>
                  <span aria-hidden="true">☝</span><span>{t.passkeyAdd}</span>
                </button>
              ) : null}
              <button type="button" className="logout-btn" onClick={async () => { speak(LOGIN_MSG.loggedOut[lang], LANGS[lang].recog); await logout(); }} title={t.logout} aria-label={t.logout}>
                <LogoutIcon size={18} /><span>{t.logout}</span>
              </button>
            </div>
          ) : null}
          <button
            type="button"
            className={assist ? "assist-toggle on" : "assist-toggle"}
            aria-pressed={assist}
            title={t.assist}
            onClick={() => {
              const next = !assist;
              setAssist(next);
              if (next) speak(MSG.greeting(user?.name ?? "")[lang], LANGS[lang].recog);
            }}
          >
            <SpeakerIcon size={18} /><span>{assist ? t.assistOn : t.assist}</span>
          </button>
          <div className="langs" role="group" aria-label="Language / భాష / भाषा">
            {Object.entries(LANGS).map(([code, l]) => (
              <button key={code} type="button" className={code === lang ? "lang active" : "lang"} onClick={() => setLang(code)} aria-pressed={code === lang}>
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const path = usePathname();
  const nav = useNav();
  const tapHear = useTapToHear();
  const { role } = useWorker();
  if (path.startsWith("/confirm") || path.startsWith("/login") || path.startsWith("/signup") || !role) return null;
  return (
    <nav className="bottomnav" aria-label="Main">
      {nav.map(({ href, label, Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} onClick={(e) => tapHear(e, href, label)} className={active ? "bn active" : "bn"} aria-current={active ? "page" : undefined}>
            <Icon size={22} /><span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function Footer() {
  const { t } = useLang();
  const [engine, setEngine] = useState("none");
  useEffect(() => { loadVoiceConfig().then(() => setEngine(voiceEngine())); }, []);
  return <footer className="foot">{t.footer}{engine === "wispr" ? <span className="wispr-badge"> · {t.voiceByWispr}</span> : null}</footer>;
}
