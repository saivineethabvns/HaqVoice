// Deterministic, read-only analysis over ONE worker's entries. The model picks the parameters; every number is computed here.
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86400000));

function weekStart(s) { // Monday of the week
  const d = new Date(`${s}T00:00:00Z`);
  return addDays(s, -((d.getUTCDay() + 6) % 7));
}
const KEY = {
  contractor: (e) => e.contractorName,
  status: (e) => e.status,
  kind: (e) => e.kind,
  day: (e) => e.date,
  week: (e) => weekStart(e.date),
  month: (e) => e.date.slice(0, 7),
  year: (e) => e.date.slice(0, 4),
};

/** Apply the filters the model may ask for. Dates are YYYY-MM-DD, inclusive. */
export function filterEntries(entries, f = {}, now = new Date()) {
  let start = /^\d{4}-\d{2}-\d{2}$/.test(f.start_date ?? "") ? f.start_date : null;
  const end = /^\d{4}-\d{2}-\d{2}$/.test(f.end_date ?? "") ? f.end_date : null;
  if (!start && Number.isFinite(f.since_days) && f.since_days > 0) start = addDays(iso(now), -Math.floor(f.since_days) + 1);
  const name = String(f.contractor_name ?? "").trim().toLowerCase();
  return entries.filter((e) =>
    (!start || e.date >= start) && (!end || e.date <= end) &&
    (!f.kind || e.kind === f.kind) && (!f.status || e.status === f.status) &&
    (!name || e.contractorName.toLowerCase().includes(name) || name.includes(e.contractorName.toLowerCase())));
}

function measure(rows, metric, op) {
  const vals = rows.map((e) => (metric === "days" ? e.days : metric === "daily_wage" ? (e.days > 0 ? e.amount / e.days : null) : e.amount)).filter((v) => v !== null);
  if (op === "count") return rows.length;
  if (!vals.length) return null;
  const sum = vals.reduce((a, b) => a + b, 0);
  const out = op === "avg" ? sum / vals.length : op === "min" ? Math.min(...vals) : op === "max" ? Math.max(...vals) : sum;
  return Math.round(out * 100) / 100;
}

/** metric: amount | days | daily_wage; operation: sum | count | avg | min | max; group_by optional. */
export function aggregate(entries, input = {}, now = new Date()) {
  const metric = ["amount", "days", "daily_wage"].includes(input.metric) ? input.metric : "amount";
  const op = ["sum", "count", "avg", "min", "max"].includes(input.operation) ? input.operation : "sum";
  const rows = filterEntries(entries, input, now);
  const filters = { contractor: input.contractor_name || "all", kind: input.kind || "work and payment", status: input.status || "any status", from: input.start_date || null, to: input.end_date || null };
  if (KEY[input.group_by]) {
    const groups = new Map();
    for (const e of rows) { const k = KEY[input.group_by](e); groups.set(k, [...(groups.get(k) ?? []), e]); }
    return { metric, operation: op, filters, groups: [...groups].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, r]) => ({ key, value: measure(r, metric, op), entries: r.length })) };
  }
  return { metric, operation: op, filters, value: measure(rows, metric, op), entries: rows.length, distinct_work_days: new Set(rows.filter((e) => e.kind === "work").map((e) => e.date)).size };
}

/** Same measure over two date ranges, with the difference worked out here. */
export function comparePeriods(entries, input = {}, now = new Date()) {
  const base = { ...input, start_date: undefined, end_date: undefined, since_days: undefined };
  const one = (a, b) => aggregate(entries, { ...base, start_date: a, end_date: b }, now);
  const A = one(input.period_a_start, input.period_a_end);
  const B = one(input.period_b_start, input.period_b_end);
  const diff = A.value !== null && B.value !== null ? Math.round((A.value - B.value) * 100) / 100 : null;
  return { period_a: { from: input.period_a_start, to: input.period_a_end, value: A.value, entries: A.entries }, period_b: { from: input.period_b_start, to: input.period_b_end, value: B.value, entries: B.entries }, a_minus_b: diff, metric: A.metric, operation: A.operation };
}

/** "If I work N more days": N x the worker's usual daily wage (from real work entries). Hypothetical only. */
export function project(entries, input = {}, now = new Date()) {
  const days = Number(input.days);
  if (!Number.isFinite(days) || days <= 0 || days > 366) return { error: "days must be a positive number" };
  const rows = filterEntries(entries, { contractor_name: input.contractor_name, kind: "work", since_days: input.since_days }, now).filter((e) => e.status !== "disputed" && e.days > 0);
  const d = rows.reduce((s, e) => s + e.days, 0);
  if (!d) return { error: "no work records to base an estimate on" };
  const rate = Math.round(rows.reduce((s, e) => s + e.amount, 0) / d);
  return { hypothetical: true, based_on_entries: rows.length, usual_daily_wage: rate, extra_days: days, estimated_extra_earnings: rate * days, note: "estimate only; not recorded, not confirmed" };
}
