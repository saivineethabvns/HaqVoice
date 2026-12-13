// Ledger rules. All functions take a db handle so tests can use an in-memory DB.
import crypto from "node:crypto";

export const LINK_VALID_DAYS = 7;

export function listWorkers(db) {
  return db.prepare("SELECT id, name, daily_rate AS dailyRate, language FROM workers ORDER BY id").all();
}

export function listContractors(db) {
  return db
    .prepare("SELECT id, name, site, aliases FROM contractors ORDER BY id")
    .all()
    .map((c) => ({ ...c, aliases: c.aliases.split(",").map((a) => a.trim()).filter(Boolean) }));
}

const ENTRY_SELECT = `
  SELECT e.id, e.worker_id AS workerId, w.name AS workerName, e.contractor_id AS contractorId, c.name AS contractorName,
         e.kind, e.entry_date AS date, e.days, e.hours, e.rate, e.amount, e.is_advance AS isAdvance,
         e.transcript, e.source, e.loc_lat AS locLat, e.loc_lng AS locLng, e.loc_accuracy AS locAccuracy, e.status, e.dispute_reason AS disputeReason, e.created_at AS createdAt, e.resolved_at AS resolvedAt
  FROM entries e
  JOIN workers w ON w.id = e.worker_id
  JOIN contractors c ON c.id = e.contractor_id`;

export function listEntries(db, { workerId, contractorId, status } = {}) {
  const where = [];
  const args = [];
  if (workerId) { where.push("e.worker_id = ?"); args.push(Number(workerId)); }
  if (contractorId) { where.push("e.contractor_id = ?"); args.push(Number(contractorId)); }
  if (status) { where.push("e.status = ?"); args.push(status); }
  const sql = `${ENTRY_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY e.entry_date DESC, e.id DESC`;
  return db.prepare(sql).all(...args).map((e) => ({ ...e, isAdvance: !!e.isAdvance }));
}

export function getEntry(db, id) {
  const e = db.prepare(`${ENTRY_SELECT} WHERE e.id = ?`).get(Number(id));
  return e ? { ...e, isAdvance: !!e.isAdvance } : null;
}

function totals(rows) {
  const get = (kind, status) => rows.find((r) => r.kind === kind && r.status === status) ?? { total: 0, n: 0 };
  const earned = get("work", "confirmed").total;
  const paid = get("payment", "confirmed").total;
  const pEarned = get("work", "pending").total;
  const pPaid = get("payment", "pending").total;
  return {
    confirmed: { earned, paid, balance: earned - paid },
    pending: { earned: pEarned, paid: pPaid, count: get("work", "pending").n + get("payment", "pending").n },
    disputed: { earned: get("work", "disputed").total, paid: get("payment", "disputed").total, count: get("work", "disputed").n + get("payment", "disputed").n },
    ifAllPendingAccepted: earned + pEarned - (paid + pPaid),
  };
}

/**
 * Balance rules (computed in code, never by a language model):
 *  - the wage of each recorded workday counts once (entry amount), never hours x rate
 *  - only CONFIRMED entries count toward the confirmed balance
 *  - PENDING entries are reported separately as worker-reported, never silently counted
 *  - DISPUTED entries stay visible and are excluded until resolved
 * Returns the overall totals plus a breakdown per contractor.
 */
export function summarise(db, workerId) {
  const rows = db
    .prepare(
      `SELECT e.contractor_id AS contractorId, c.name AS name, e.kind, e.status, SUM(e.amount) AS total, COUNT(*) AS n
       FROM entries e JOIN contractors c ON c.id = e.contractor_id
       WHERE e.worker_id = ? GROUP BY e.contractor_id, e.kind, e.status ORDER BY e.contractor_id`
    )
    .all(Number(workerId));
  const byContractor = [];
  for (const r of rows) {
    if (!byContractor.find((c) => c.contractorId === r.contractorId)) byContractor.push({ contractorId: r.contractorId, name: r.name });
  }
  for (const c of byContractor) Object.assign(c, totals(rows.filter((r) => r.contractorId === c.contractorId)));

  // Overall = sum of the per-contractor numbers.
  const all = totals([]);
  for (const c of byContractor) {
    all.confirmed.earned += c.confirmed.earned;
    all.confirmed.paid += c.confirmed.paid;
    all.pending.earned += c.pending.earned;
    all.pending.paid += c.pending.paid;
    all.pending.count += c.pending.count;
    all.disputed.earned += c.disputed.earned;
    all.disputed.paid += c.disputed.paid;
    all.disputed.count += c.disputed.count;
  }
  all.confirmed.balance = all.confirmed.earned - all.confirmed.paid;
  all.ifAllPendingAccepted = all.confirmed.earned + all.pending.earned - (all.confirmed.paid + all.pending.paid);
  return { ...all, byContractor };
}

export function logEvent(db, entryId, actor, action, detail = null) {
  db.prepare("INSERT INTO events (entry_id, actor, action, detail) VALUES (?, ?, ?, ?)").run(Number(entryId), actor, action, detail);
}

export function listEvents(db, entryId) {
  return db.prepare("SELECT id, actor, action, detail, at FROM events WHERE entry_id = ? ORDER BY id").all(Number(entryId));
}

export function validateNewEntry(body) {
  const errors = [];
  if (!Number.isInteger(Number(body.workerId)) || Number(body.workerId) <= 0) errors.push("workerId required");
  if (!Number.isInteger(Number(body.contractorId)) || Number(body.contractorId) <= 0) errors.push("contractorId required");
  if (!["work", "payment"].includes(body.kind)) errors.push("kind must be work or payment");
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) errors.push("amount must be between 1 and 1000000");
  if (body.kind === "work") {
    const days = Number(body.days);
    if (!Number.isFinite(days) || days <= 0 || days > 31) errors.push("days must be between 0.5 and 31");
    if (body.hours !== undefined && body.hours !== null && !(Number(body.hours) > 0 && Number(body.hours) <= 24 * 31)) errors.push("hours out of range");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date ?? "")) errors.push("date must be YYYY-MM-DD");
  return errors;
}

/** A usable GPS fix: real coordinates only. Returns null when absent or out of range (the entry is then saved untagged). */
export function cleanLocation(loc) {
  const lat = Number(loc?.lat), lng = Number(loc?.lng);
  if (loc?.lat == null || loc?.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const acc = Number(loc.accuracy);
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, accuracy: Number.isFinite(acc) && acc >= 0 ? Math.round(Math.min(acc, 100000)) : null };
}

export function addEntry(db, body) {
  const errors = validateNewEntry(body);
  if (errors.length) return { ok: false, errors };
  const workerId = Number(body.workerId);
  const contractorId = Number(body.contractorId);
  if (!db.prepare("SELECT id FROM workers WHERE id = ?").get(workerId)) return { ok: false, errors: ["unknown worker"] };
  if (!db.prepare("SELECT id FROM contractors WHERE id = ?").get(contractorId)) return { ok: false, errors: ["unknown contractor"] };

  // A workday's wage counts once: a second live work entry for the same worker, contractor and date is a duplicate.
  // A payment is a duplicate only when an identical one is still pending.
  const dup =
    body.kind === "work"
      ? db
          .prepare("SELECT id FROM entries WHERE worker_id = ? AND contractor_id = ? AND kind = 'work' AND entry_date = ? AND status IN ('pending', 'confirmed')")
          .get(workerId, contractorId, body.date)
      : db
          .prepare("SELECT id FROM entries WHERE worker_id = ? AND contractor_id = ? AND kind = 'payment' AND entry_date = ? AND amount = ? AND status = 'pending'")
          .get(workerId, contractorId, body.date, Math.round(Number(body.amount)));
  if (dup) return { ok: false, errors: ["duplicate"], duplicateOf: dup.id };

  const loc = cleanLocation(body.location);
  const id = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO entries (worker_id, contractor_id, kind, entry_date, days, hours, rate, amount, is_advance, transcript, source, loc_lat, loc_lng, loc_accuracy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        workerId,
        contractorId,
        body.kind,
        body.date,
        body.kind === "work" ? Number(body.days) : null,
        body.kind === "work" && body.hours ? Number(body.hours) : null,
        body.kind === "work" ? Math.round(Number(body.rate ?? 0)) : null,
        Math.round(Number(body.amount)),
        body.isAdvance ? 1 : 0,
        String(body.transcript ?? "").slice(0, 500),
        body.source === "typed" ? "typed" : "voice",
        loc?.lat ?? null, loc?.lng ?? null, loc?.accuracy ?? null
      );
    logEvent(db, info.lastInsertRowid, "worker", "created", (body.source === "typed" ? "typed" : "voice") + (loc ? ", location tagged" : ""));
    return Number(info.lastInsertRowid);
  })();
  return { ok: true, id };
}

export function resolveEntry(db, id, { status, reason, contractorId, via = "contractor page" }) {
  if (!["confirmed", "disputed"].includes(status)) return { ok: false, errors: ["status must be confirmed or disputed"] };
  if (status === "disputed" && !String(reason ?? "").trim()) return { ok: false, errors: ["a reason is required to dispute"] };
  const row = db.prepare("SELECT id, status, contractor_id AS contractorId FROM entries WHERE id = ?").get(Number(id));
  if (!row) return { ok: false, errors: ["not found"], notFound: true };
  if (contractorId && Number(contractorId) !== row.contractorId) return { ok: false, errors: ["not your entry"], forbidden: true };
  if (row.status !== "pending") return { ok: false, errors: ["already resolved"] };
  db.transaction(() => {
    db.prepare("UPDATE entries SET status = ?, dispute_reason = ?, resolved_at = datetime('now') WHERE id = ?").run(
      status,
      status === "disputed" ? String(reason).trim().slice(0, 300) : null,
      Number(id)
    );
    logEvent(db, id, "contractor", status, status === "disputed" ? `${via}: ${String(reason).trim().slice(0, 300)}` : via);
  })();
  return { ok: true };
}

// ---------- confirmation links (valid for 7 days, one entry per link) ----------

export function createLink(db, entryId, now = new Date()) {
  const entry = db.prepare("SELECT id, status FROM entries WHERE id = ?").get(Number(entryId));
  if (!entry) return { ok: false, errors: ["not found"], notFound: true };
  if (entry.status !== "pending") return { ok: false, errors: ["already resolved"] };

  const live = db
    .prepare("SELECT token, expires_at AS expiresAt FROM verifications WHERE entry_id = ? AND responded_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1")
    .get(Number(entryId), now.toISOString());
  if (live) return { ok: true, token: live.token, expiresAt: live.expiresAt, reused: true };

  const token = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(now.getTime() + LINK_VALID_DAYS * 24 * 3600 * 1000).toISOString();
  db.transaction(() => {
    db.prepare("INSERT INTO verifications (entry_id, token, created_at, expires_at) VALUES (?, ?, ?, ?)").run(Number(entryId), token, now.toISOString(), expiresAt);
    logEvent(db, entryId, "worker", "link_created", `expires ${expiresAt}`);
  })();
  return { ok: true, token, expiresAt };
}

/** state: 'valid' | 'expired' | 'answered'. The entry carries only what the contractor needs to see. */
export function getLink(db, token, now = new Date()) {
  const v = db.prepare("SELECT id, entry_id AS entryId, expires_at AS expiresAt, responded_at AS respondedAt FROM verifications WHERE token = ?").get(String(token));
  if (!v) return null;
  const entry = getEntry(db, v.entryId);
  let state = "valid";
  if (v.respondedAt || entry.status !== "pending") state = "answered";
  else if (new Date(v.expiresAt) <= now) state = "expired";
  return { state, expiresAt: v.expiresAt, entry };
}

export function respondViaToken(db, token, { status, reason }, now = new Date()) {
  const link = getLink(db, token, now);
  if (!link) return { ok: false, errors: ["invalid link"], notFound: true };
  if (link.state === "expired") {
    logEvent(db, link.entry.id, "system", "link_expired_attempt");
    return { ok: false, errors: ["link expired"], expired: true };
  }
  if (link.state === "answered") return { ok: false, errors: ["already resolved"], answered: true };
  const res = resolveEntry(db, link.entry.id, { status, reason, via: "confirmation link" });
  if (!res.ok) return res;
  db.prepare("UPDATE verifications SET responded_at = ?, response = ?, reason = ? WHERE token = ?").run(
    now.toISOString(),
    status,
    status === "disputed" ? String(reason).trim().slice(0, 300) : null,
    String(token)
  );
  return { ok: true };
}
