"use client";

import { useCallback, useEffect, useState } from "react";
import { EntryRow, inr } from "../components";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { CheckIcon, CloseIcon, AlertIcon, ClockIcon } from "../icons";
import { alertText } from "../../lib/insights-text";

export default function ContractorPage() {
  const { t, lang } = useLang();
  const { contractor } = useWorker();
  const contractorId = contractor?.id ?? null;
  const [entries, setEntries] = useState([]);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState("");
  const [ins, setIns] = useState(null);

  const refresh = useCallback(async () => {
    if (!contractorId) return;
    const d = await fetch("/api/entries").then((r) => r.json());
    setEntries(d.entries);
    fetch("/api/insights").then((r) => (r.ok ? r.json() : null)).then(setIns).catch(() => {});
  }, [contractorId]);

  useEffect(() => { refresh(); }, [refresh]);

  async function resolve(id, status) {
    setError("");
    const reason = reasons[id] ?? "";
    if (status === "disputed" && !reason.trim()) {
      setError(t.needReason);
      return;
    }
    const res = await fetch(`/api/entries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) setError(t.updateFail);
    await refresh();
  }

  const pending = entries.filter((e) => e.status === "pending");
  const done = entries.filter((e) => e.status !== "pending");
  const pendingTotal = pending.reduce((s, e) => s + (e.kind === "work" ? e.amount : -e.amount), 0);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{contractor?.name ?? " "}</h1>
          <p>{contractor?.site || t.contractorLabel}</p>
        </div>
      </div>

      {ins && ins.workers ? (
        <>
          <section className="kpis" aria-label={t.cDash}>
            <div className="card kpi"><span className="k">{t.cOwed}</span><strong>{inr(ins.totals.owed)}</strong></div>
            <div className="card kpi"><span className="k">{t.cPending}</span><strong>{ins.totals.pendingCount}</strong></div>
            <div className="card kpi"><span className="k">{t.cReply}</span><strong>{ins.totals.avgResponseHours === null ? "–" : `${ins.totals.avgResponseHours}${t.insHours}`}</strong></div>
            <div className="card kpi"><span className="k">{t.cDisputeRate}</span><strong>{Math.round(ins.totals.disputeRate * 100)}%</strong></div>
          </section>
          {ins.alerts.length > 0 ? (
            <section className="card" aria-label={t.insAlerts}>
              <h2 className="h2">{t.insAlerts}</h2>
              <ul className="alerts">
                {ins.alerts.map((a, i) => (
                  <li key={i} className={`alert ${a.severity}`}>
                    <span className="a-ico">{a.severity === "info" ? <ClockIcon size={18} /> : <AlertIcon size={18} />}</span>
                    <span className="a-text">{alertText(a, lang)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {ins.workers.length > 0 ? (
            <section className="card">
              <h2 className="h2">{t.cWorkers}</h2>
              <div className="crows">
                {ins.workers.map((w) => (
                  <div key={w.workerId} className="crow">
                    <span className="cav" aria-hidden="true">{w.name.slice(0, 1)}</span>
                    <div className="crow-main">
                      <div className="crow-top"><strong>{w.name}</strong><strong>{inr(Math.max(w.balance, 0))}</strong></div>
                      <div className="meter" role="img" aria-label={`${t.cPaidOf} ${w.paidPct ?? 0}%`}><span style={{ width: `${w.paidPct ?? 0}%` }} /></div>
                      <div className="crow-stats muted small">
                        <span>{w.paidPct ?? 0}% {t.cPaidOf}</span>
                        <span>{t.cLastPaid}: {w.daysSinceLastPayment === null ? t.cNever : t.cDaysAgo(w.daysSinceLastPayment)}</span>
                        {w.pending > 0 ? <span>{t.cPending}: {w.pending}</span> : null}
                        {w.disputed > 0 ? <span>{t.insDisputes}: {w.disputed}</span> : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      <section className="card">
        <h2>{t.waiting} <span className="count">{pending.length}</span></h2>
        {pending.length > 0 ? <div className="note">{t.pendingNet(inr(pendingTotal))}</div> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        <ul className="entries">
          {pending.map((e) => (
            <EntryRow key={e.id} entry={e} showWorker>
              <div className="actions">
                <input
                  placeholder={t.reasonPh}
                  value={reasons[e.id] ?? ""}
                  onChange={(ev) => setReasons({ ...reasons, [e.id]: ev.target.value })}
                  aria-label={`Reason for entry ${e.id}`}
                />
                <button className="yes" onClick={() => resolve(e.id, "confirmed")}><CheckIcon size={18} />{t.confirm}</button>
                <button className="no" onClick={() => resolve(e.id, "disputed")}><CloseIcon size={18} />{t.dispute}</button>
              </div>
            </EntryRow>
          ))}
          {pending.length === 0 ? <li className="empty">{t.nothingWaiting}</li> : null}
        </ul>
      </section>

      <section className="card">
        <h2>{t.resolved}</h2>
        <ul className="entries">
          {done.map((e) => <EntryRow key={e.id} entry={e} showWorker />)}
        </ul>
      </section>
    </div>
  );
}
