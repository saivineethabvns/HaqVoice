# HaqVoice (हक़ की आवाज़)

A voice-first, **two-sided** wage ledger for daily-wage construction workers in India.
Theme: **Livelihoods and small business** (Scaler × Wispr Flow hackathon, Round 2).

A worker says, in Hindi, Telugu or English, *"Aaj Raju ke liye 8 ghante kaam kiya, meri mazdoori 800 rupaye hai"*.
HaqVoice reads it back, asks "sahi hai?", and saves it as **pending**. With the worker's consent it creates a
confirmation link (valid 7 days) that the contractor opens on their phone to **confirm or dispute**. A dispute needs a
reason and the original entry is kept. Silence is never agreement. The worker can ask
*"Raju ne mujhe kitne paise dene baaki hain?"* and hear the confirmed balance, separate from what is still unconfirmed.

## Run it (no keys needed)

```bash
docker compose up --build
# open http://localhost:3000   (use Chrome or Edge for voice)
```

Without Docker: `npm install && npm run dev`. Tests: `npm test`.

## 3-minute demo script

| Time | Do | Say |
|---|---|---|
| 0:00 | Open the app. Point at the language switch. | The problem: wages are agreed verbally, so there is no shared record. |
| 0:20 | Pick **Ramesh Kumar** (Hindi). Tap **Record Work**. | *"Aaj Raju ke liye 8 ghante kaam kiya. Meri mazdoori 800 rupaye hai."* |
| 0:50 | The app reads it back. Correct it. | *"Nahi, 900 rupaye."* It reads back again. Then *"Haan."* |
| 1:10 | It asks about sending a link. | *"Haan."* Show the WhatsApp and copy buttons. |
| 1:25 | Open the link (or the **Contractor** tab as Raju). | Confirm one entry. Dispute another and show that a reason is required. |
| 1:55 | Back on the worker page, tap **Check Balance**. | *"Raju."* It says Raju owes ₹2,600 (12 days × ₹800 − ₹7,000), and says pending entries are not counted. |
| 2:25 | Switch to **Lakshmi Naidu** (Telugu) or **Daniel Thomas** (English). | Same flow, other languages. |
| 2:45 | Show the typed fallback. | Impact, limits, and the pilot plan. |

## How it works

| Piece | Choice |
|---|---|
| Speech in / out | Browser Web Speech API: Hindi (`hi-IN`), Telugu (`te-IN`), English (`en-IN`). No cloud keys. |
| Understanding | Rule-based parser ([lib/parser.js](lib/parser.js)): Devanagari, Telugu and Roman script, spoken numbers, contractor names, hours, dates (*kal*, *parso*). Nothing is invented: a missing value is asked for. |
| Conversation | [lib/dialog.js](lib/dialog.js): one question at a time, corrections by voice (*"nahi, 900"*), and a question when the recogniser's other guesses read a number differently (800 vs 1800). |
| Storage | SQLite (`better-sqlite3`): workers, contractors, entries, verification links, and an event log of every action. |
| App | Next.js (App Router), one Docker container on port 3000. |

**Ledger rules** ([lib/ledger.js](lib/ledger.js)), computed in code, never by a model:
a workday's wage counts once (never hours × rate); only **confirmed** entries make the balance; **pending** entries are
shown separately as worker-reported; **disputed** entries stay visible but are not counted; balances are **per contractor**.

## Optional AI help (off by default)

The app needs no keys. If you set `ANTHROPIC_API_KEY` (see `.env.example`), a language model is used **only** for a new
sentence the built-in rules could not understand, for example unusual mixed-language phrasing ([lib/llm.js](lib/llm.js)).

- The model only **extracts** facts, as a forced tool call. It never saves anything, never calculates a balance and never
  decides a status.
- Everything it returns is **checked in code**: a number is accepted only if the worker actually said it, the contractor must
  be a known one, and dates are worked out by the server. Anything missing is asked about.
- The worker still hears the read-back and must say yes before anything is saved. The screen shows "Understood with AI".
- **Privacy:** only the spoken sentence and the contractor names are sent. Not the worker's name or any stored record.
- On any error or timeout the app silently uses its normal "please say it again" reply.

## Dependencies and failure modes

- **Browser speech recognition** needs Chrome or Edge and internet (Chrome sends audio to Google's service). If the mic is
  denied or the site is too noisy, the **typed box** and Yes/No buttons run the same steps.
- **Unclear speech:** low-confidence or blank audio gets "please say it again" and the conversation state is kept.
- **Speech synthesis** only reads replies aloud. If the browser has no voice for the chosen language (Telugu voices are often
  missing on Windows), the app says so and shows the reply on screen. Listening still works.
- **SQLite and Docker** only. No API keys and no external services at runtime.

## What is mocked or simplified (honest list)

- **No login.** Anyone can pick a worker or contractor in the dropdown. A pilot would use phone OTP.
- **The confirmation link is the contractor's only credential**, so anyone with the link can answer. A pilot would add OTP.
- **WhatsApp sharing is a `wa.me` link** that opens WhatsApp with a prefilled message. Nothing is sent by the server.
- **The parser is rules by default.** It handles the phrasings in the tests; unusual sentences get a
  "please say it again" question, unless the optional AI help above is switched on. The AI path is tested with a fake
  model only; it has not been run against the live API.
- **Telugu and Hindi wording was written without a native-speaker review.**
- **Demo data is seeded**: three workers (Hindi, Telugu, English) and two contractors (Raju, Suresh).
  If the database schema changes, the demo database is rebuilt from the seed.
- **The record is not legal proof.** It is a dated, shared record that makes disputes visible.
- No wage summaries or PDF export yet.

## Pilot plan

Two or three construction sites in one city. Get worker and contractor consent first, run for 30 days, and measure
the share of shifts logged by voice, the share confirmed by contractors, and whether workers can state their balance correctly.
