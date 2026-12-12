"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { LANGS } from "../lib/messages";
import { useLang } from "./lang";
import { speak, stopSpeaking } from "./speech";
import { SpeakerIcon } from "./icons";

// Voice Assist Mode: a simpler screen plus audio on every card, for people who cannot read.
const Ctx = createContext({ assist: false, setAssist: () => {} });
export const useAssist = () => useContext(Ctx);

export function AssistProvider({ children }) {
  const [assist, setAssistState] = useState(false);
  useEffect(() => { setAssistState(localStorage.getItem("haqvoice-assist") === "1"); }, []);
  useEffect(() => { document.body.classList.toggle("assist", assist); }, [assist]);
  const setAssist = (v) => {
    setAssistState(v);
    localStorage.setItem("haqvoice-assist", v ? "1" : "0");
    if (!v) stopSpeaking();
  };
  return <Ctx.Provider value={{ assist, setAssist }}>{children}</Ctx.Provider>;
}

/** A small speaker button that reads `msg` ({hi,te,en} or string) in the chosen language. */
export function SpeakButton({ msg, size = 18, className = "" }) {
  const { lang, t } = useLang();
  return (
    <button
      type="button"
      className={`speakbtn ${className}`}
      title={t.btnListen}
      aria-label={t.btnListen}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const text = typeof msg === "string" ? msg : msg?.[lang];
        if (text) speak(text, LANGS[lang].recog);
      }}
    >
      <SpeakerIcon size={size} />
    </button>
  );
}
