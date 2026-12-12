"use client";

import { useCallback, useEffect, useState } from "react";
import { EntryRow, inr } from "../components";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { CheckIcon, CloseIcon } from "../icons";

export default function ContractorPage() {
  const { t } = useLang();
  const { contractor } = useWorker();
  const contractorId = contractor?.id ?? null;
  const [entries, setEntries] = useState([]);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!contractorId) return;
    const d = await fetch("/api/entries").then((r) => r.json());
    setEntries(d.entries);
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
