"use client";

import { useLang } from "./lang";

export const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

export function EntryRow({ entry, children, showWorker = false }) {
  const { t } = useLang();
  const cls = entry.status;
  const title = entry.kind === "work" ? t.work(entry.days, entry.rate, entry.hours) : entry.isAdvance ? t.advance : t.payment;
  const sign = entry.kind === "work" ? "+" : "−";
  // A worker sees which contractor an entry is with; a contractor sees which worker sent it.
  const who = showWorker ? entry.workerName : entry.contractorName;
  return (
    <li className={`entry ${cls}`}>
      <div className="entry-main">
        <div>
          <strong>{title}</strong>
          <div className="muted">{entry.date}{who ? ` · ${who}` : ""}</div>
          {entry.transcript ? <div className="quote">“{entry.transcript}” <em>({entry.source})</em></div> : null}
          {entry.status === "disputed" && entry.disputeReason ? <div className="reason">{t.contractorSays}: {entry.disputeReason}</div> : null}
        </div>
        <div className="entry-side">
          <div className={`amount ${entry.kind}`}>{sign}{inr(entry.amount)}</div>
          <span className={`badge ${cls}`}>{t.status[entry.status]}</span>
        </div>
      </div>
      {children}
    </li>
  );
}
