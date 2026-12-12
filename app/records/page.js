"use client";

import { useEffect, useState } from "react";
import { EntryRow } from "../components";
import { useLang } from "../lang";
import { useWorker } from "../worker";

const FILTERS = ["all", "pending", "confirmed", "disputed"];

export default function RecordsPage() {
  const { t } = useLang();
  const { entries, ready, worker } = useWorker();
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("filter");
    if (FILTERS.includes(f)) setFilter(f);
  }, []);

  const count = (f) => (f === "all" ? entries.length : entries.filter((e) => e.status === f).length);
  const shown = filter === "all" ? entries : entries.filter((e) => e.status === filter);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t.recordsTitle}</h1>
          <p>{t.recordsSub}{worker ? ` · ${worker.name}` : ""}</p>
        </div>
      </div>
      <div className="filters" role="tablist" aria-label="Filter">
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? `fchip active ${f}` : `fchip ${f}`} onClick={() => setFilter(f)}>
            {f === "all" ? t.fAll : t.status[f]} <span className="count">{count(f)}</span>
          </button>
        ))}
      </div>
      <section className="card">
        {!ready ? <div className="skeleton" style={{ height: 240, borderRadius: 16 }} /> : (
          <ul className="entries">
            {shown.map((e) => <EntryRow key={e.id} entry={e} />)}
            {shown.length === 0 ? <li className="empty">{t.noneHere}</li> : null}
          </ul>
        )}
      </section>
    </div>
  );
}
