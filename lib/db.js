import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { hashPassword } from "./auth.js";

export const DEMO_PASSWORD = "haqvoice1";
export const DEMO_PIN = "1234";
const SCHEMA_VERSION = 4;

function isoDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Demo accounts used to have 9000000001-style numbers; move any old database to the easy-to-read ones.
const OLD_DEMO = { workers: { 9000000001: "9876543210", 9000000002: "9812345678", 9000000003: "9786543210" }, contractors: { 9100000001: "9988776655", 9100000002: "9955443322" } };

function setDemoPins(db) {
  for (const [table, map] of Object.entries(OLD_DEMO)) {
    for (const [from, to] of Object.entries(map)) db.prepare(`UPDATE ${table} SET phone = ? WHERE phone = ? AND NOT EXISTS (SELECT 1 FROM ${table} WHERE phone = ?)`).run(to, from, to);
  }
  const demoPin = hashPassword(DEMO_PIN);
  for (const [table, phones] of [["workers", ["9876543210", "9812345678", "9786543210"]], ["contractors", ["9988776655", "9955443322"]]]) {
    for (const p of phones) db.prepare(`UPDATE ${table} SET pin_hash = ? WHERE phone = ? AND pin_hash IS NULL`).run(demoPin, p);
  }
}

function init(db) {
  // Demo data only: a database from an older schema is rebuilt from the seed.
  if (db.pragma("user_version", { simple: true }) < SCHEMA_VERSION) {
    db.exec(`
      DROP TABLE IF EXISTS events;
      DROP TABLE IF EXISTS verifications;
      DROP TABLE IF EXISTS entries;
      DROP TABLE IF EXISTS workers;
      DROP TABLE IF EXISTS contractors;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS contractors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      site TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '',         -- comma separated spellings (Latin, Devanagari, Telugu)
      phone TEXT UNIQUE,
      password_hash TEXT
    );
    CREATE TABLE IF NOT EXISTS workers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      daily_rate INTEGER NOT NULL,
      language TEXT NOT NULL DEFAULT 'hi' CHECK (language IN ('hi', 'te', 'en')),
      phone TEXT UNIQUE,
      password_hash TEXT
    );
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id INTEGER NOT NULL REFERENCES workers(id),
      contractor_id INTEGER NOT NULL REFERENCES contractors(id),
      kind TEXT NOT NULL CHECK (kind IN ('work', 'payment')),
      entry_date TEXT NOT NULL,
      days REAL,
      hours REAL,
      rate INTEGER,
      amount INTEGER NOT NULL CHECK (amount >= 0),
      is_advance INTEGER NOT NULL DEFAULT 0,
      transcript TEXT,
      source TEXT NOT NULL DEFAULT 'voice',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'disputed')),
      dispute_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_entries_worker ON entries(worker_id, contractor_id, entry_date);
    CREATE TABLE IF NOT EXISTS verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL REFERENCES entries(id),
      token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      responded_at TEXT,
      response TEXT,
      reason TEXT
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL REFERENCES entries(id),
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // PIN login (4 digits, for people who cannot type): added without a schema bump so real accounts are kept.
  for (const table of ["workers", "contractors"]) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === "pin_hash")) db.exec(`ALTER TABLE ${table} ADD COLUMN pin_hash TEXT`);
  }
  // Location proof: where the worker's phone was when the entry was saved (added without a schema bump).
  const entryCols = db.prepare("PRAGMA table_info(entries)").all().map((c) => c.name);
  for (const col of ["loc_lat REAL", "loc_lng REAL", "loc_accuracy INTEGER"]) if (!entryCols.includes(col.split(" ")[0])) db.exec(`ALTER TABLE entries ADD COLUMN ${col}`);
  // Passkeys (WebAuthn): only public keys are stored, never biometrics.
  db.exec(`
    CREATE TABLE IF NOT EXISTS passkeys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK (role IN ('worker', 'contractor')),
      user_id INTEGER NOT NULL,
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  setDemoPins(db);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);

  if (db.prepare("SELECT COUNT(*) AS n FROM contractors").get().n > 0) return;

  const demoHash = hashPassword(DEMO_PASSWORD); // demo accounts only; real users register with their own password
  db.transaction(() => {
    const addC = db.prepare("INSERT INTO contractors (name, site, aliases, phone, password_hash) VALUES (?, ?, ?, ?, ?)");
    const raju = addC.run("Raju", "Andheri East tower site", "raju,राजू,రాజు", "9988776655", demoHash).lastInsertRowid;
    const suresh = addC.run("Suresh", "Powai housing site", "suresh,सुरेश,సురేష్,సురేశ్", "9955443322", demoHash).lastInsertRowid;

    const addW = db.prepare("INSERT INTO workers (name, daily_rate, language, phone, password_hash) VALUES (?, ?, ?, ?, ?)");
    const ramesh = addW.run("Ramesh Kumar", 700, "hi", "9876543210", demoHash).lastInsertRowid; // Hindi
    const lakshmi = addW.run("Lakshmi Naidu", 600, "te", "9812345678", demoHash).lastInsertRowid; // Telugu
    const daniel = addW.run("Daniel Thomas", 650, "en", "9786543210", demoHash).lastInsertRowid; // English

    const ins = db.prepare(
      `INSERT INTO entries (worker_id, contractor_id, kind, entry_date, days, hours, rate, amount, is_advance, transcript, source, status, dispute_reason, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'voice', ?, ?, CASE WHEN ? = 'pending' THEN NULL ELSE datetime('now') END)`
    );
    const work = (w, c, off, days, rate, status, transcript, reason = null) =>
      ins.run(w, c, "work", isoDate(off), days, days === 1 ? 8 : days * 8, rate, Math.round(days * rate), 0, transcript, status, reason, status);
    const pay = (w, c, off, amount, adv, status, transcript) =>
      ins.run(w, c, "payment", isoDate(off), null, null, null, amount, adv ? 1 : 0, transcript, status, null, status);

    // The pitch story: Ramesh, Raju, ₹800 a day x 12 days = ₹9,600, paid ₹7,000, so ₹2,600 is owed.
    for (let off = -14; off <= -3; off++) work(ramesh, raju, off, 1, 800, "confirmed", "आज राजू के लिए 8 घंटे काम किया, मज़दूरी 800 रुपये है");
    pay(ramesh, raju, -10, 2000, false, "confirmed", "राजू ने मुझे दो हज़ार रुपये दिए");
    pay(ramesh, raju, -6, 3000, false, "confirmed", "राजू ने मुझे तीन हज़ार रुपये दिए");
    pay(ramesh, raju, -2, 2000, false, "confirmed", "राजू ने मुझे दो हज़ार रुपये दिए");
    work(ramesh, raju, -2, 1, 800, "disputed", "kal Raju ke liye poora din kaam kiya, 800 rupaye", "Site band tha, barish thi");
    work(ramesh, raju, -1, 1, 800, "pending", "kal Raju ke liye poora din kaam kiya, 800 rupaye");
    // A second contractor, so balances are per contractor.
    work(ramesh, suresh, -20, 1, 700, "confirmed", "Suresh ke liye poora din kaam kiya, 700 rupaye");
    work(ramesh, suresh, -19, 1, 700, "confirmed", "Suresh ke liye poora din kaam kiya, 700 rupaye");
    pay(ramesh, suresh, -18, 500, false, "pending", "Suresh ne paanch sau rupaye diye");

    // Lakshmi (Telugu)
    work(lakshmi, suresh, -3, 1, 600, "confirmed", "ఈ రోజు సురేష్ కోసం 8 గంటలు పని చేశాను, కూలీ 600 రూపాయలు");
    work(lakshmi, suresh, -2, 1, 600, "confirmed", "ఈ రోజు సురేష్ కోసం 8 గంటలు పని చేశాను, కూలీ 600 రూపాయలు");
    pay(lakshmi, suresh, -1, 500, false, "pending", "సురేష్ ఐదు వందల రూపాయలు ఇచ్చారు");

    // Daniel (English)
    work(daniel, raju, -4, 1, 650, "confirmed", "worked 8 hours for Raju, daily wage 650 rupees");
    work(daniel, raju, -3, 1, 650, "confirmed", "worked 8 hours for Raju, daily wage 650 rupees");
    work(daniel, raju, -2, 0.5, 650, "confirmed", "worked 4 hours for Raju, daily wage 650 rupees");
    pay(daniel, raju, -2, 400, true, "confirmed", "Raju paid me 400 rupees advance");
    work(daniel, raju, -1, 1, 650, "pending", "worked 8 hours for Raju yesterday, daily wage 650 rupees");
  })();
  setDemoPins(db);
}

export function getDb() {
  if (!globalThis.__haqvoiceDb) {
    const file = process.env.DB_PATH || path.join(process.cwd(), "data", "haqvoice.db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    init(db);
    globalThis.__haqvoiceDb = db;
  }
  return globalThis.__haqvoiceDb;
}

// For tests: an isolated in-memory database with the same schema and seed.
export function openMemoryDb() {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  init(db);
  return db;
}
