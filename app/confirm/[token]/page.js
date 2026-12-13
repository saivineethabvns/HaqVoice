"use client";

import { mapUrl, coordText } from "../../../lib/maps";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useLang } from "../../lang";
import { inr } from "../../components";
import { CheckIcon, CloseIcon, ShieldIcon } from "../../icons";

// The page a contractor opens from the WhatsApp link. One entry, two big buttons.
export default function ConfirmPage() {
  const { token } = useParams();
  const { t } = useLang();
  const [data, setData] = useState(null); // { state, entry, expiresAt }
  const [reason, setReason] = useState("");
  const [result, setResult] = useState(null); // 'confirmed' | 'disputed' | 'expired' | 'answered'
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/confirm/${token}`).then(async (r) => setData(r.ok ? await r.json() : { state: "invalid" }));
  }, [token]);

  async function respond(status) {
    setError("");
    if (status === "disputed" && !reason.trim()) {
      setError(t.needReason);
      return;
    }
    const res = await fetch(`/api/confirm/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason }),
    });
    if (res.ok) return setResult(status);
    const body = await res.json().catch(() => ({}));
    if (body.expired) return setResult("expired");
    if (body.answered) return setResult("answered");
    setError(t.updateFail);
  }

  if (!data) return <div className="card center muted">…</div>;

  const e = data.entry;
  const state = result ?? (data.state === "valid" ? "valid" : data.state);
  const message =
    state === "confirmed" ? t.cpConfirmed
    : state === "disputed" ? t.cpDisputed
    : state === "expired" ? t.cpExpired
    : state === "answered" ? t.cpAnswered
    : state === "invalid" ? t.cpInvalid
    : null;

  return (
    <div className="confirm-wrap stack">
      <section className="card">
        <h2><ShieldIcon size={20} />{t.cpTitle}</h2>
        {e ? (
          <div className="confirm-box">
            <div className="muted">{t.cpWorker}: <strong>{e.workerName}</strong></div>
            <div className="muted">{t.cpDate}: {e.date}</div>
            <div className="confirm-line">
              {e.kind === "work" ? t.cpWork(e.days, e.hours, e.rate) : e.isAdvance ? t.cpAdvance : t.cpPayment}
            </div>
            {e.locLat != null ? <div className="muted"><a className="map-link" href={mapUrl(e.locLat, e.locLng)} target="_blank" rel="noopener noreferrer">📍 {t.viewMap}</a> <span className="small">· {coordText(e.locLat, e.locLng)}</span></div> : null}
            <div className="confirm-amount">{t.cpAmount}: {inr(e.amount)}</div>
          </div>
        ) : null}

        {message ? <div className={`note ${state === "confirmed" ? "ok" : ""}`}>{message}</div> : null}

        {state === "valid" ? (
          <>
            <p className="muted">{t.cpSilence}</p>
            {error ? <p className="error" role="alert">{error}</p> : null}
            <div className="actions">
              <input placeholder={t.cpReasonPh} value={reason} onChange={(ev) => setReason(ev.target.value)} aria-label={t.cpReasonPh} />
              <button className="yes" onClick={() => respond("confirmed")}><CheckIcon size={18} />{t.confirm}</button>
              <button className="no" onClick={() => respond("disputed")}><CloseIcon size={18} />{t.dispute}</button>
            </div>
            {data.expiresAt ? <p className="muted">{t.linkUntil}: {new Date(data.expiresAt).toLocaleDateString()}</p> : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
