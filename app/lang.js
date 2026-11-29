"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { T } from "../lib/strings";
import { LANGS } from "../lib/messages";

const LangContext = createContext({ lang: "hi", setLang: () => {}, t: T.hi });

export function LangProvider({ children }) {
  const [lang, setLangState] = useState("hi");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("haqvoice-lang");
      if (saved && LANGS[saved]) setLangState(saved);
    } catch { /* storage may be blocked */ }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l) => {
    if (!LANGS[l]) return;
    setLangState(l);
    try { localStorage.setItem("haqvoice-lang", l); } catch { /* ignore */ }
  }, []);

  const value = useMemo(() => ({ lang, setLang, t: T[lang] }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
