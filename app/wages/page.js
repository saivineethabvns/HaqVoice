"use client";

import Link from "next/link";
import { inr } from "../components";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { wagesMessage, } from "../../lib/nav";
import { balanceMessage } from "../../lib/messages";
import { ArrowUpIcon, ArrowDownIcon, ClockIcon, AlertIcon, ChevronIcon } from "../icons";

export default function WagesPage() {
  const { t } = useLang();
  const { summary, ready, worker } = useWorker();

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t.wagesTitle}</h1>
          <p>{t.wagesSub}{worker ? ` · ${worker.name}` : ""}</p>
        </div>
        {summary ? <SpeakButton msg={wagesMessage(summary)} size={22} className="big" /> : null}
      </div>
      {!ready ? <div className="skeleton" style={{ height: 200, borderRadius: 20 }} /> : null}
      {summary && summary.confirmed.earned > 0 ? (
        <section className="card" aria-label={t.owed}>
          <div className="splitbar" role="img" aria-label={`${t.received} ${inr(summary.confirmed.paid)}, ${t.owed} ${inr(Math.max(summary.confirmed.balance, 0))}`}>
            <span className="got" style={{ width: `${Math.min(100, (summary.confirmed.paid / summary.confirmed.earned) * 100)}%` }} />
          </div>
          <div className="split-legend">
            <span><i className="dot got" />{t.received} <strong>{inr(summary.confirmed.paid)}</strong></span>
            <span><i className="dot owed" />{t.owed} <strong>{inr(Math.max(summary.confirmed.balance, 0))}</strong></span>
          </div>
        </section>
      ) : null}
      <div className="wages-grid">
        {summary?.byContractor.map((c) => (
          <section key={c.contractorId} className="card wage-card">
            <div className="wc-head">
              <span className="cav" aria-hidden="true">{c.name.slice(0, 1)}</span>
              <div><strong>{c.name}</strong><div className="muted small">{t.confirmedBalance}</div></div>
              <div className={`amount big-amt ${c.confirmed.balance < 0 ? "payment" : "work"}`}>{inr(c.confirmed.balance)}</div>
              <SpeakButton msg={balanceMessage(summary, c.contractorId)} />
            </div>
            <div className="pair-light">
              <div><span className="k"><ArrowUpIcon size={14} />{t.earned}</span><strong>{inr(c.confirmed.earned)}</strong></div>
              <div><span className="k"><ArrowDownIcon size={14} />{t.received}</span><strong>{inr(c.confirmed.paid)}</strong></div>
            </div>
            {c.pending.count > 0 ? <Link href="/records?filter=pending" className="attn pending"><span className="a-ico"><ClockIcon size={18} /></span><span className="a-text"><strong>{t.attnPending(c.pending.count)}</strong></span><ChevronIcon size={18} /></Link> : null}
            {c.disputed.count > 0 ? <Link href="/records?filter=disputed" className="attn disputed"><span className="a-ico"><AlertIcon size={18} /></span><span className="a-text"><strong>{t.attnDisputed(c.disputed.count)}</strong></span><ChevronIcon size={18} /></Link> : null}
          </section>
        ))}
      </div>
      {ready && summary?.byContractor.length === 0 ? <div className="empty">{t.noEntries}</div> : null}
    </div>
  );
}
