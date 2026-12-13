"use client";

import { useLang } from "./lang";
import { SpeakButton } from "./assist";
import { entryMessage } from "../lib/nav";
import { mapUrl, coordText } from "../lib/maps";
import { LANGS } from "../lib/messages";
import { HammerIcon, RupeeIcon, CheckIcon, ClockIcon, AlertIcon } from "./icons";

export const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

const STATUS_ICON = { pending: ClockIcon, confirmed: CheckIcon, disputed: AlertIcon };

export function EntryRow({ entry, children, showWorker = false, highlight = false }) {
  const { t, lang } = useLang();
  const dateText = new Date(`${entry.date}T00:00:00`).toLocaleDateString(LANGS[lang].recog, { day: "numeric", month: "long" });
  const cls = entry.status;
  const title = entry.kind === "work" ? t.work(entry.days, entry.rate, entry.hours) : entry.isAdvance ? t.advance : t.payment;
  const sign = entry.kind === "work" ? "+" : "−";
  const Icon = entry.kind === "work" ? HammerIcon : RupeeIcon;
  const SIcon = STATUS_ICON[entry.status] ?? ClockIcon;
  // A worker sees which contractor an entry is with; a contractor sees which worker sent it.
  const who = showWorker ? entry.workerName : entry.contractorName;
  return (
    <li className={`entry ${cls}${highlight ? " fresh" : ""}`}>
      <div className="entry-main">
        <span className={`entry-ico ${entry.kind}`}><Icon size={20} /></span>
        <div className="entry-body">
          <strong>{title}</strong>
          <div className="muted">{entry.date}{who ? ` · ${who}` : ""}</div>
          {entry.transcript ? <div className="quote">“{entry.transcript}” <em>({entry.source})</em></div> : null}
          {entry.locLat != null ? (
            <div className="muted">
              <a className="map-link" href={mapUrl(entry.locLat, entry.locLng)} target="_blank" rel="noopener noreferrer" title={coordText(entry.locLat, entry.locLng)}>📍 {t.viewMap}</a>
              <span className="small"> · {coordText(entry.locLat, entry.locLng)}{entry.locAccuracy != null ? ` (±${entry.locAccuracy} m)` : ""}</span>
            </div>
          ) : null}
          {entry.status === "disputed" && entry.disputeReason ? <div className="reason">{t.contractorSays}: {entry.disputeReason}</div> : null}
        </div>
        <div className="entry-side">
          <div className={`amount ${entry.kind}`}>{sign}{inr(entry.amount)}</div>
          <SpeakButton msg={entryMessage(entry, dateText)} />
          <span className={`badge ${cls}`}><SIcon size={12} strokeWidth={3} />{t.status[entry.status]}</span>
        </div>
      </div>
      {children}
    </li>
  );
}
