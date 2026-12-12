"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LANGS } from "../lib/messages";
import { useLang } from "./lang";
import { useWorker } from "./worker";
import { useAssist } from "./assist";
import { MSG } from "../lib/messages";
import { speak } from "./speech";
import { SpeakerIcon, MicIcon, HomeIcon, ListIcon, WalletIcon, HelpIcon, BriefcaseIcon } from "./icons";

function useNav() {
  const { t } = useLang();
  return [
    { href: "/", label: t.navHome, Icon: HomeIcon },
    { href: "/records", label: t.navRecords, Icon: ListIcon },
    { href: "/wages", label: t.navWages, Icon: WalletIcon },
    { href: "/help", label: t.navHelp, Icon: HelpIcon },
    { href: "/contractor", label: t.navContractor, Icon: BriefcaseIcon },
  ];
}

export function Header() {
  const path = usePathname();
  const { lang, setLang, t } = useLang();
  const { workers, workerId, setWorkerId, worker } = useWorker();
  const nav = useNav();
  const { assist, setAssist } = useAssist();
  const workerArea = !path.startsWith("/contractor") && !path.startsWith("/confirm");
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
        <nav className="tabs" aria-label="Main">
          {nav.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className={(href === "/" ? path === "/" : path.startsWith(href)) ? "tab active" : "tab"}>
              <Icon size={18} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="top-controls">
          {workerArea && workers.length > 0 ? (
            <label className="switcher" title="Demo: switch worker">
              <span className="sw-avatar" aria-hidden="true">{(worker?.name ?? "?").slice(0, 1)}</span>
              <select
                aria-label="Demo user"
                value={workerId ?? ""}
                onChange={(e) => {
                  const w = workers.find((x) => x.id === Number(e.target.value));
                  setWorkerId(w.id);
                  if (w.language) setLang(w.language); // each demo user speaks their own language
                }}
              >
                {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            className={assist ? "assist-toggle on" : "assist-toggle"}
            aria-pressed={assist}
            title={t.assist}
            onClick={() => {
              const next = !assist;
              setAssist(next);
              if (next) speak(MSG.greeting(worker?.name ?? "")[lang], LANGS[lang].recog);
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
  if (path.startsWith("/confirm")) return null;
  return (
    <nav className="bottomnav" aria-label="Main">
      {nav.map(({ href, label, Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} className={active ? "bn active" : "bn"} aria-current={active ? "page" : undefined}>
            <Icon size={22} /><span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function Footer() {
  const { t } = useLang();
  return <footer className="foot">{t.footer}</footer>;
}
