"use client";

import { useEffect, useState } from "react";
import { inr } from "../components";
import { useLang } from "../lang";
import { useWorker } from "../worker";
import { SpeakButton } from "../assist";
import { alertText, summaryText } from "../../lib/insights-text";
import { AlertIcon, ClockIcon, ArrowUpIcon, ArrowDownIcon } from "../icons";

const GRADE_KEY = { good: "gGood", fair: "gFair", poor: "gPoor", new: "gNew" };

function Trend({ weeks, label }) {
  const max = Math.max(1, ...weeks.map((w) => w.earned));
  return (
    <div className="bars" role="img" aria-label={label}>
      {weeks.map((w, i) => (
        <div key={w.start} className="bar-col" title={`${w.start}: ${inr(w.earned)}`}>
          <span className="bar-val">{w.earned ? inr(w.earned) : ""}</span>
          <span className={i === weeks.length - 1 ? "bar now" : "bar"} style={{ height: `${Math.max(3, (w.earned / max) * 100)}%` }} />
          <span className="bar-lbl">{w.start.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

export default function InsightsPage() {
  const { t, lang } = useLang();
  const { worker, entries, ready } = useWorker();
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!worker) return;
    fetch("/api/insights").then((r) => (r.ok ? r.json() : null)).then(setData).catch(() => {});
  }, [worker, entries]);

  const name = worker?.name.split(" ")[0] ?? "";
  const summary = data ? summaryText(data, name, lang) : "";
  const speakMsg = data ? { hi: summaryText(data, name, "hi"), te: summaryText(data, name, "te"), en: summaryText(data, name, "en") } : null;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t.insTitle}</h1>
          <p>{t.insSub}{worker ? ` · ${worker.name}` : ""}</p>
        </div>
        {speakMsg ? <SpeakButton msg={speakMsg} size={22} className="big" /> : null}
      </div>

      {!data || !ready ? <div className="skeleton" style={{ height: 220, borderRadius: 20 }} /> : data.contractors.length === 0 ? (
        <div className="empty">{t.insEmpty}</div>
      ) : (
        <>
          <section className="kpis">
            <div className="card kpi">
              <span className="k">{t.insWeek}</span>
              <strong>{inr(data.thisWeek.earned)}</strong>
              <span className="muted small">
                {data.thisWeek.days} {t.insDays}
                {data.trendPct !== null ? (
                  <span className={data.trendPct >= 0 ? "delta up" : "delta down"}>
                    {data.trendPct >= 0 ? <ArrowUpIcon size={12} /> : <ArrowDownIcon size={12} />}{Math.abs(data.trendPct)}% {t.insVsLast}
                  </span>
                ) : null}
              </span>
            </div>
            <div className="card kpi">
              <span className="k">{t.insAvg}</span>
              <strong>{data.last30.avgDaysPerWeek} {t.insDays}</strong>
              <span className="muted small">{inr(data.last30.earned)} / 30</span>
            </div>
            <div className="card kpi">
              <span className="k">{t.insOwed}</span>
              <strong>{inr(data.owedTotal)}</strong>
              <a className="wa-link" href={`https://wa.me/?text=${encodeURIComponent(summary)}`} target="_blank" rel="noreferrer">{t.insShare}</a>
            </div>
          </section>

          <section className="card" aria-label={t.insAlerts}>
            <h2 className="h2">{t.insAlerts}</h2>
            {data.alerts.length === 0 ? <p className="muted">{t.insNoAlerts}</p> : (
              <ul className="alerts">
                {data.alerts.map((a, i) => (
                  <li key={i} className={`alert ${a.severity}`}>
                    <span className="a-ico">{a.severity === "info" ? <ClockIcon size={18} /> : <AlertIcon size={18} />}</span>
                    <span className="a-text">{alertText(a, lang)}</span>
                    <SpeakButton msg={{ hi: alertText(a, "hi"), te: alertText(a, "te"), en: alertText(a, "en") }} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2 className="h2">{t.insTrend}</h2>
            <Trend weeks={data.weeks} label={t.insTrend} />
          </section>

          <section className="card">
            <h2 className="h2">{t.insContractors}</h2>
            <p className="muted small">{t.insHint}</p>
            <div className="crows">
              {data.contractors.map((c) => (
                <div key={c.contractorId} className="crow">
                  <span className="cav" aria-hidden="true">{c.name.slice(0, 1)}</span>
                  <div className="crow-main">
                    <div className="crow-top">
                      <strong>{c.name}</strong>
                      <span className={`grade ${c.grade}`}>{t[GRADE_KEY[c.grade]]}{c.grade !== "new" ? ` · ${c.score}` : ""}</span>
                    </div>
                    <div className="meter" role="img" aria-label={`${t.insPaid} ${c.paidPct ?? 0}%`}><span style={{ width: `${c.paidPct ?? 0}%` }} /></div>
                    <div className="crow-stats muted small">
                      <span>{c.paidPct ?? 0}% {t.insPaid} · {inr(Math.max(c.balance, 0))} {t.owed}</span>
                      <span>{t.insDisputes}: {c.disputed}</span>
                      {c.avgRate ? <span>{t.insAvgRate}: {inr(c.avgRate)}</span> : null}
                      {c.avgResponseHours !== null ? <span>{t.insReply}: {c.avgResponseHours}{t.insHours}</span> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {data.disputeReasons.length > 0 ? (
            <section className="card">
              <h2 className="h2">{t.insDisputeReasons}</h2>
              <ul className="reasons">
                {data.disputeReasons.map((d) => (
                  <li key={d.id}><strong>{d.contractorName}</strong> · {d.date} · {inr(d.amount)}<br /><span className="muted">“{d.reason}”</span></li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
