"use client";

// Navigation for people who cannot read: a mic on every page, spoken page names, and tap-to-hear tabs.
import { useEffect, useRef, useState, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LANGS } from "../lib/messages";
import { detectNav, NAV_MSG, PAGE_MSG } from "../lib/nav";
import { useLang } from "./lang";
import { useWorker } from "./worker";
import { useAssist } from "./assist";
import { speak, stopSpeaking, listenOnce, voiceSupported } from "./speech";
import { MicIcon } from "./icons";

/** With spoken help on, the first touch on a tab says its name and the second opens it. */
export function useTapToHear() {
  const { lang } = useLang();
  const { assist } = useAssist();
  const armed = useRef({ href: "", at: 0 });
  return useCallback((e, href, label) => {
    if (!assist) return;
    const now = Date.now();
    if (armed.current.href === href && now - armed.current.at < 8000) return; // second touch: let the link open
    e.preventDefault();
    armed.current = { href, at: now };
    speak(`${label}. ${NAV_MSG.tapAgain[lang]}`, LANGS[lang].recog);
  }, [assist, lang]);
}

/** Floating mic on every page except Home (which has its own): say "records", "wages", "insights", "home", "log out". */
export function VoiceNav() {
  const path = usePathname();
  const router = useRouter();
  const { lang, setLang } = useLang();
  const { role, logout } = useWorker();
  const { assist } = useAssist();
  const [on, setOn] = useState(false);
  const [ok, setOk] = useState(false);
  const prev = useRef(null);

  useEffect(() => setOk(voiceSupported()), []);

  // Say where we are when the page changes (spoken help on).
  useEffect(() => {
    const before = prev.current;
    prev.current = path;
    if (!assist || !role || before === null || before === path) return;
    const m = PAGE_MSG[path] ?? PAGE_MSG[Object.keys(PAGE_MSG).find((k) => k !== "/" && path.startsWith(k))];
    if (m) speak(m[lang], LANGS[lang].recog);
  }, [path, assist, role, lang]);

  async function press() {
    if (on) return;
    stopSpeaking();
    setOn(true);
    let text = "";
    try { text = (await listenOnce(LANGS[lang].recog, undefined, (t) => !!detectNav(t))).text; } catch { /* mic problem: stay silent */ }
    setOn(false);
    const say = (m) => speak(m[lang], LANGS[lang].recog);
    if (!text.trim()) return;
    let nav = detectNav(text);
    if (!nav) { // not a phrase we know: let the AI work out what was meant
      nav = await fetch("/api/navigate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) })
        .then((r) => (r.ok ? r.json() : null)).then((d) => d?.nav ?? null).catch(() => null);
    }
    if (!nav) { // not a command: if it is a question about their records, answer it
      const ans = role === "worker"
        ? await fetch("/api/parse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang, today: new Date().toLocaleDateString("en-CA") }) })
            .then((r) => (r.ok ? r.json() : null)).catch(() => null)
        : null;
      if (ans?.state === "answer" && ans.reply?.[lang]) return speak(ans.reply[lang], LANGS[lang].recog);
      if (ans?.state === "balance" && ans.reply?.[lang]) return speak(ans.reply[lang], LANGS[lang].recog);
      return say(NAV_MSG.hint);
    }
    if (nav.type === "stop") return stopSpeaking();
    if (nav.type === "lang") { setLang(nav.lang); return speak(NAV_MSG.lang[nav.lang], LANGS[nav.lang].recog); }
    if (nav.type === "logout") { await say(NAV_MSG.logout); return logout(); }
    if (role === "contractor") return say(NAV_MSG.hint);
    if (nav.type === "route") { router.push(nav.href); return say(NAV_MSG[nav.key] ?? NAV_MSG.records); }
    if (nav.type === "back") { router.push("/"); return say(NAV_MSG.home); }
    if (nav.type === "help") { router.push("/help"); return say(NAV_MSG.help); }
    if (nav.type === "disputes") { router.push("/records?filter=disputed"); return say(NAV_MSG.records); }
    return say(NAV_MSG.hint);
  }

  const authPage = path.startsWith("/login") || path.startsWith("/signup") || path.startsWith("/confirm");
  if (!role || authPage || !ok || (path === "/" && role === "worker")) return null;
  return (
    <button type="button" className={on ? "voicenav on" : "voicenav"} onClick={press} aria-label={NAV_MSG.hint[lang]} title={NAV_MSG.hint[lang]}>
      <MicIcon size={28} />
    </button>
  );
}
