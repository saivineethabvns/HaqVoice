"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LANGS } from "../lib/messages";
import { useLang } from "./lang";

export function Header() {
  const path = usePathname();
  const { lang, setLang, t } = useLang();
  const tabs = [
    { href: "/", label: t.navWorker },
    { href: "/contractor", label: t.navContractor },
  ];
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <span className="logo" aria-hidden="true">H</span>
          <span>
            <b>HaqVoice</b>
            <small>{t.tagline}</small>
          </span>
        </Link>
        <div className="top-controls">
          <nav className="tabs" aria-label="View">
            {tabs.map((i) => (
              <Link key={i.href} href={i.href} className={path === i.href ? "tab active" : "tab"}>{i.label}</Link>
            ))}
          </nav>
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

export function Footer() {
  const { t } = useLang();
  return <footer className="foot">{t.footer}</footer>;
}
