// Worker insights: earnings trend, per-contractor reliability and proactive alerts.
// Everything is computed in code from the ledger (never by a language model) and returns language-neutral
// data (codes + numbers); the UI turns codes into sentences in the worker's language.

const DAY = 24 * 3600 * 1000;
export const WEEKS = 8;
export const STALE_PENDING_DAYS = 3;
export const UNPAID_ALERT_DAYS = 7;
export const SLOW_RESPONSE_HOURS = 72;

const dayNum = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);
const todayIso = (now) => now.toISOString().slice(0, 10);
const sqlTime = (s) => Date.parse(`${s.replace(" ", "T")}Z`);
const round1 = (n) => Math.round(n * 10) / 10;

/** Monday (as a day number) of the week containing day number d. */
const weekStart = (d) => d - ((((d + 3) % 7) + 7) % 7);

function weekly(entries, today) {
  const thisMonday = weekStart(today);
  const weeks = [];
  for (let i = WEEKS - 1; i >= 0; i--) {
    const start = thisMonday - i * 7;
    weeks.push({ start: new Date(start * DAY).toISOString().slice(0, 10), days: 0, earned: 0 });
  }
  for (const e of entries) {
    if (e.kind !== "work" || e.status === "disputed") continue;
    const idx = Math.floor((weekStart(dayNum(e.date)) - (thisMonday - (WEEKS - 1) * 7)) / 7);
    if (idx < 0 || idx >= WEEKS) continue;
    weeks[idx].days += e.days ?? 0;
    weeks[idx].earned += e.amount;
  }
  return weeks;
}

function contractorStats(entries, today, now) {
  const ids = [...new Set(entries.map((e) => e.contractorId))];
  return ids.map((contractorId) => {
    const mine = entries.filter((e) => e.contractorId === contractorId);
    const name = mine[0].contractorName;
    const work = mine.filter((e) => e.kind === "work");
    const pay = mine.filter((e) => e.kind === "payment");
    const confirmedWork = work.filter((e) => e.status === "confirmed");
    const confirmedPay = pay.filter((e) => e.status === "confirmed");
    const earned = confirmedWork.reduce((s, e) => s + e.amount, 0);
    const paid = confirmedPay.reduce((s, e) => s + e.amount, 0);
    const balance = earned - paid;
    const resolved = mine.filter((e) => e.status !== "pending");
    const disputed = mine.filter((e) => e.status === "disputed");
    const pending = mine.filter((e) => e.status === "pending");

    const waits = resolved
      .filter((e) => e.resolvedAt && e.createdAt)
      .map((e) => (sqlTime(e.resolvedAt) - sqlTime(e.createdAt)) / 3600000)
      .filter((h) => Number.isFinite(h) && h >= 0);
    const avgResponseHours = waits.length ? round1(waits.reduce((a, b) => a + b, 0) / waits.length) : null;

    const lastPay = confirmedPay.map((e) => e.date).sort().pop() ?? null;
    const oldestWork = confirmedWork.map((e) => e.date).sort()[0] ?? null;
    const daysSinceLastPayment = lastPay ? today - dayNum(lastPay) : null;
    const oldestPendingDays = pending.length ? Math.max(...pending.map((e) => today - dayNum(e.date))) : 0;
    const disputeRate = resolved.length ? round1(disputed.length / resolved.length) : 0;
    const paidPct = earned > 0 ? Math.min(100, Math.round((paid / earned) * 100)) : null;

    // Reliability score 0-100. Starts perfect and loses points for disputes, slow answers and unpaid balance.
    let score = 100;
    score -= disputeRate * 40;
    if (avgResponseHours !== null) score -= avgResponseHours > SLOW_RESPONSE_HOURS ? 15 : avgResponseHours > 24 ? 7 : 0;
    if (earned > 0) score -= (1 - Math.min(1, paid / earned)) * 30;
    if (balance > 0 && (daysSinceLastPayment ?? (oldestWork ? today - dayNum(oldestWork) : 0)) >= 14) score -= 10;
    score = Math.max(0, Math.min(100, Math.round(score)));
    const enough = resolved.length + confirmedPay.length >= 2;
    const grade = !enough ? "new" : score >= 75 ? "good" : score >= 50 ? "fair" : "poor";

    return {
      contractorId, name, grade, score, earned, paid, balance, paidPct,
      confirmedDays: confirmedWork.reduce((s, e) => s + (e.days ?? 0), 0),
      resolved: resolved.length, disputed: disputed.length, disputeRate,
      pending: pending.length, oldestPendingDays, avgResponseHours,
      daysSinceLastPayment, oldestWork,
      avgRate: confirmedWork.some((e) => e.days > 0) ? Math.round(confirmedWork.reduce((a, e) => a + e.amount, 0) / confirmedWork.reduce((a, e) => a + (e.days ?? 0), 0)) : null,
    };
  }).sort((a, b) => b.balance - a.balance);
}

function buildAlerts(contractors, entries, today) {
  const alerts = [];
  for (const c of contractors) {
    if (c.pending > 0 && c.oldestPendingDays >= STALE_PENDING_DAYS) {
      alerts.push({ code: "stale_pending", severity: "warn", contractorId: c.contractorId, name: c.name, n: c.pending, days: c.oldestPendingDays });
    }
    const quiet = c.daysSinceLastPayment ?? (c.oldestWork ? today - dayNum(c.oldestWork) : 0);
    if (c.balance > 0 && quiet >= UNPAID_ALERT_DAYS) {
      alerts.push({ code: "unpaid", severity: c.balance > 0 && quiet >= 14 ? "high" : "warn", contractorId: c.contractorId, name: c.name, amount: c.balance, days: quiet, neverPaid: c.daysSinceLastPayment === null });
    }
    if (c.resolved >= 3 && c.disputeRate >= 0.3) {
      alerts.push({ code: "many_disputes", severity: "warn", contractorId: c.contractorId, name: c.name, n: c.disputed, rate: c.disputeRate });
    }
    if (c.avgResponseHours !== null && c.resolved >= 2 && c.avgResponseHours > SLOW_RESPONSE_HOURS) {
      alerts.push({ code: "slow", severity: "info", contractorId: c.contractorId, name: c.name, hours: c.avgResponseHours });
    }
  }
  const lastWork = entries.filter((e) => e.kind === "work").map((e) => dayNum(e.date)).sort((a, b) => b - a)[0];
  if (lastWork !== undefined && today - lastWork >= 4) alerts.push({ code: "no_recent_entry", severity: "info", days: today - lastWork });
  const order = { high: 0, warn: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}


export const RATE_TOLERANCE = 0.9; // a day paid under 90% of the usual daily wage is flagged

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const effRate = (e) => (e.days > 0 ? e.amount / e.days : 0);

/** Wage-gap alerts: days paid under the worker's usual rate, and a contractor whose recent rate fell. */
function rateAlerts(entries, dailyRate) {
  const out = [];
  const byC = new Map();
  for (const e of entries) {
    if (e.kind !== "work" || e.status === "disputed" || !(e.days > 0)) continue;
    if (!byC.has(e.contractorId)) byC.set(e.contractorId, []);
    byC.get(e.contractorId).push(e);
  }
  for (const [contractorId, rows] of byC) {
    const name = rows[0].contractorName;
    if (dailyRate > 0) {
      const low = rows.filter((e) => effRate(e) < dailyRate * RATE_TOLERANCE);
      if (low.length) {
        const shortfall = Math.round(low.reduce((s, e) => s + (dailyRate * e.days - e.amount), 0));
        out.push({ code: "low_rate", severity: "warn", contractorId, name, n: low.length, usual: dailyRate, avg: Math.round(median(low.map(effRate))), amount: shortfall });
      }
    }
    const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.length >= 4) {
      const recent = median(ordered.slice(-3).map(effRate));
      const before = median(ordered.slice(0, -3).map(effRate));
      if (before > 0 && recent < before * RATE_TOLERANCE) out.push({ code: "rate_drop", severity: "warn", contractorId, name, was: Math.round(before), now: Math.round(recent) });
    }
  }
  return out;
}

/** Contractor dashboard: what they owe each worker, their reply record and what needs their attention. */
export function buildContractorInsights(entries, now = new Date()) {
  const today = dayNum(todayIso(now));
  const ids = [...new Set(entries.map((e) => e.workerId))];
  const workers = ids.map((workerId) => {
    const mine = entries.filter((e) => e.workerId === workerId);
    const sum = (kind, status) => mine.filter((e) => e.kind === kind && e.status === status).reduce((s, e) => s + e.amount, 0);
    const earned = sum("work", "confirmed");
    const paid = sum("payment", "confirmed");
    const pending = mine.filter((e) => e.status === "pending");
    const lastPay = mine.filter((e) => e.kind === "payment" && e.status === "confirmed").map((e) => e.date).sort().pop() ?? null;
    const firstWork = mine.filter((e) => e.kind === "work" && e.status === "confirmed").map((e) => e.date).sort()[0] ?? null;
    return {
      workerId, name: mine[0].workerName, earned, paid, balance: earned - paid,
      paidPct: earned > 0 ? Math.min(100, Math.round((paid / earned) * 100)) : null,
      pending: pending.length, oldestPendingDays: pending.length ? Math.max(...pending.map((e) => today - dayNum(e.date))) : 0,
      pendingNet: pending.reduce((s, e) => s + (e.kind === "work" ? e.amount : -e.amount), 0),
      disputed: mine.filter((e) => e.status === "disputed").length,
      daysSinceLastPayment: lastPay ? today - dayNum(lastPay) : null,
      quietDays: lastPay ? today - dayNum(lastPay) : firstWork ? today - dayNum(firstWork) : 0,
    };
  }).sort((a, b) => b.balance - a.balance);

  const resolved = entries.filter((e) => e.status !== "pending");
  const waits = resolved.filter((e) => e.resolvedAt && e.createdAt).map((e) => (sqlTime(e.resolvedAt) - sqlTime(e.createdAt)) / 3600000).filter((h) => Number.isFinite(h) && h >= 0);
  const alerts = [];
  const stale = workers.filter((w) => w.pending > 0 && w.oldestPendingDays >= STALE_PENDING_DAYS);
  if (stale.length) alerts.push({ code: "c_stale", severity: "warn", n: stale.reduce((s, w) => s + w.pending, 0), days: Math.max(...stale.map((w) => w.oldestPendingDays)) });
  for (const w of workers) {
    if (w.balance > 0 && w.quietDays >= UNPAID_ALERT_DAYS) alerts.push({ code: "c_owe", severity: w.quietDays >= 14 ? "high" : "warn", name: w.name, amount: w.balance, days: w.quietDays, neverPaid: w.daysSinceLastPayment === null });
  }
  const order = { high: 0, warn: 1, info: 2 };
  return {
    workers,
    totals: {
      owed: workers.reduce((s, w) => s + Math.max(w.balance, 0), 0),
      pendingCount: workers.reduce((s, w) => s + w.pending, 0),
      disputeRate: resolved.length ? round1(resolved.filter((e) => e.status === "disputed").length / resolved.length) : 0,
      avgResponseHours: waits.length ? round1(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
    },
    alerts: alerts.sort((a, b) => order[a.severity] - order[b.severity]),
  };
}

/** entries: listEntries() output for one worker. Returns everything the Insights page shows. */
export function buildInsights(entries, now = new Date(), { dailyRate = 0 } = {}) {
  const today = dayNum(todayIso(now));
  const weeks = weekly(entries, today);
  const thisWeek = weeks[WEEKS - 1];
  const lastWeek = weeks[WEEKS - 2];
  const trendPct = lastWeek.earned > 0 ? Math.round(((thisWeek.earned - lastWeek.earned) / lastWeek.earned) * 100) : null;

  const last30 = entries.filter((e) => e.kind === "work" && e.status !== "disputed" && today - dayNum(e.date) < 30 && today - dayNum(e.date) >= 0);
  const days30 = last30.reduce((s, e) => s + (e.days ?? 0), 0);
  const earned30 = last30.reduce((s, e) => s + e.amount, 0);

  const contractors = contractorStats(entries, today, now);
  const disputeReasons = entries
    .filter((e) => e.status === "disputed" && e.disputeReason)
    .map((e) => ({ id: e.id, contractorName: e.contractorName, date: e.date, amount: e.amount, reason: e.disputeReason }));

  return {
    weeks,
    thisWeek: { days: thisWeek.days, earned: thisWeek.earned },
    lastWeek: { days: lastWeek.days, earned: lastWeek.earned },
    trendPct,
    last30: { days: days30, earned: earned30, avgDaysPerWeek: round1((days30 / 30) * 7) },
    contractors,
    alerts: [...buildAlerts(contractors, entries, today), ...rateAlerts(entries, dailyRate)].sort((a, b) => ({ high: 0, warn: 1, info: 2 }[a.severity] - { high: 0, warn: 1, info: 2 }[b.severity])),
    disputeReasons,
    owedTotal: contractors.reduce((s, c) => s + Math.max(c.balance, 0), 0),
  };
}
