# HaqVoice

A voice-first, two-sided wage record for daily-wage construction workers in India. A worker says, in Hindi, Telugu, English or any Indian language (here considered only Telugu, Hindi, English), what they did and what they are owed. HaqVoice reads it back and saves it as **pending**. With the worker's consent, the contractor opens a link (valid 7 days) and **confirms or disputes** each entry. Silence is never agreement.

Scaler × Wispr Flow hackathon, Round 2. \
Theme: Livelihoods and small business.

## Live links

Workers site:
https://haqvoice-uo8q.onrender.com/api/auth/demo?as=worker&key=demo2026abc

Contractors site:
https://haqvoice-uo8q.onrender.com/api/auth/demo?as=contractor&key=demo2026abc


## Run it

```bash
npm install && npm run dev
# open http://localhost:3000 (use Chrome or Edge for voice)
```

Accounts: sign up with a mobile number and password (worker or contractor). Demo accounts, password `haqvoice1`: workers 9876543210 (Hindi), 9812345678 (Telugu), 9786543210 (English); contractors 9988776655 (Raju), 9955443322 (Suresh).

Tests: `npm test`. An OpenAI key is optional (`OPENAI_API_KEY`); without it the rule-based parser still works. Hosted deploy: see `render.yaml` (Render, uses the Dockerfile).

## How it works

- **Speech:** [Wispr Flow](https://api-docs.wisprflow.ai) when `WISPR_API_KEY` is set ([lib/wispr.js](lib/wispr.js)): the browser records a 16 kHz WAV, our server forwards it (the key never reaches the browser) and the text comes back. Without a key, or if Wispr fails, it falls back to the browser Web Speech API (`hi-IN`, `te-IN`, `en-IN`). A Wispr Flow desktop app can also dictate into the "type instead" box. Audio is sent to Wispr Flow only when the key is set.
- **Understanding:** rule-based parser in [lib/parser.js](lib/parser.js). A missing value is asked for, never guessed.
- **Conversation:** [lib/dialog.js](lib/dialog.js). One question at a time, voice corrections ("nahi, 900"), and a check when the recogniser is unsure between numbers (800 or 1800).
- **Storage:** SQLite (`better-sqlite3`), with an event log of every action.
- **App:** Next.js (App Router) in one Docker container on port 3000.

## Architecture

```
Browser (React client components)
  ├─ Pages: worker home, records, wages, insights, help, login/signup,
  │         contractor dashboard, /confirm/[token]
  ├─ Speech in: Wispr Flow (records 16 kHz WAV) or Web Speech API fallback
  └─ Speech out: text-to-speech read-backs (hi / te / en)
            │  fetch()
            ▼
Next.js 15 App Router server (node server.js, port 3000)
  ├─ app/api/*  route handlers
  │    auth (register / login / logout / me), parse, entries, insights,
  │    confirm/[token], wispr/transcribe, wispr/status
  ├─ lib/  business logic (plain JS modules, no framework)
  │    parser.js     rule-based understanding of Hindi/Telugu/English sentences
  │    dialog.js     one-question-at-a-time conversation state
  │    ledger.js     balances and status rules (computed in code)
  │    insights.js   trends, reliability score, alerts, wage-gap detection
  │    wispr.js      server-side proxy to Wispr Flow STT
  │    llm.js        optional OpenAI extraction (forced tool call)
  │    assistant.js  optional "ask your ledger" agent (read-only tools)
  │    auth.js       scrypt password hashes + HMAC-signed httpOnly session cookie
  │    session.js    reads the session cookie in server code
  │    db.js         schema, seeding, migrations
  │    wav.js        WAV encoding helper
  └─ SQLite file (better-sqlite3), path from DB_PATH
       tables: workers, contractors, entries, verifications, events (audit log)
            │  optional outbound HTTPS
            ▼
  api.openai.com (only if OPENAI_API_KEY is set)
  platform-api.wisprflow.ai (only if WISPR_API_KEY is set)
```

Design choices:

- **Rules first, AI optional.** The rule-based parser handles what it can. The LLM only sees sentences the rules cannot read, and its output is checked in code. It never saves records or sets status.
- **Ledger maths in code.** Only confirmed entries count toward the balance. Pending and disputed entries are shown but not counted.
- **Secrets stay on the server.** The Wispr key is used only by the server proxy.
- **Auth.** Passwords are hashed with scrypt. Sessions are an HMAC-signed httpOnly cookie.

## Technologies

| Layer | Technology |
|---|---|
| Language | JavaScript (ES modules), no TypeScript |
| Framework | Next.js 15.5.29 (App Router), with server route handlers |
| UI | React 19.0.0, react-dom 19.0.0, global CSS |
| Database | SQLite via `better-sqlite3` ^11.7.0 |
| Crypto / auth | Node `crypto`: scrypt hashing, HMAC-SHA256 signed cookies |
| Speech-to-text | Wispr Flow API (optional, server proxy), Web Speech API fallback |
| Text-to-speech | Browser speech synthesis |
| Optional AI | OpenAI Chat Completions, default model `gpt-4o-mini`, forced function calls |
| Testing | Node built-in test runner (`node --test tests/*.test.js`) |
| Build / run | `npm run dev` / `build` / `start`; two-stage Dockerfile on `node:22-bookworm-slim`, standalone output |
| Hosting | Render (`render.yaml`), database on a `/data` volume |

## Ledger rules

Computed in code in [lib/ledger.js](lib/ledger.js):

- A workday's wage counts once. It is never hours × rate.
- Only **confirmed** entries count in the balance.
- **Pending** entries are shown separately as worker-reported.
- **Disputed** entries stay visible but are not counted.
- Balances are **per contractor**.

## Optional AI help (off by default)

Set `OPENAI_API_KEY` (see [.env.example](.env.example)) and a language model handles only sentences the rules cannot read ([lib/llm.js](lib/llm.js)).

- It extracts facts as a forced tool call. It never saves, calculates or sets status.
- Code checks every value: a number must be in the worker's words, the contractor must be known, and dates are worked out by the server.
- The worker still hears the read-back and must say yes.
- Only the spoken sentence and contractor names are sent. Not the worker's name or stored records.
- Any error or timeout falls back to "please say it again".

### Ask your ledger (AI assistant, same optional key)

If the worker asks a free-form question ("how much does Raju owe me this week?", "which entries were disputed and why?"), [lib/assistant.js](lib/assistant.js) runs a small tool-using agent:

- **Read-only tools** (`get_balance`, `list_entries`). The worker id is fixed by the server; the model cannot pick another worker.
- **Maths stays in code.** Totals come from `summarise()`. The model only phrases the answer, in the worker's language, for reading aloud.
- **Grounding check.** Every number in the answer must appear in the tool results, otherwise the answer is discarded.
- **What is sent:** the question and that worker's entries (dates, amounts, statuses, contractor names, dispute reasons). Not the worker's name, transcripts or contact details.
- Tested with a fake model only (`tests/assistant.test.js`).

### Insights (trends and warnings)

[lib/insights.js](lib/insights.js) turns a worker's own ledger into analysis, computed in code (no model):

- **Earnings trend:** last 8 weeks, this week vs last week, average days per week.
- **Contractor reliability score (0-100):** from dispute rate, reply time and unpaid share of confirmed work. Shown as Reliable / Watch / Risky, or "not enough history".
- **Proactive alerts:** unanswered entries older than 3 days, balance unpaid for 7+ days, many disputes, slow replies, no work recorded for 4+ days.
- **Wage-gap detection:** days paid under the worker's usual daily rate (with the total shortfall), and a contractor whose recent rate dropped.
- **Contractor dashboard:** what the contractor owes each worker, entries waiting for their answer, their average reply time and dispute rate, with alerts for slow replies and unpaid workers.
- **Voice:** say "how am I doing this week?" and the summary opens and is read aloud.
- **Spoken and shareable:** every alert and the weekly summary can be read aloud (hi/te/en) or shared on WhatsApp.

## Limits

- **No login.** A pilot would add phone OTP.
- **The confirmation link is the contractor's only credential.** Anyone with the link can answer.
- **WhatsApp sharing** is a `wa.me` link. The server sends nothing.
- **The AI paths** (extraction and ask-your-ledger) are tested with a fake model only, not the live API.
- **Hindi and Telugu wording** has not had a native-speaker review.
- **Demo data** is seeded: three workers (Hindi, Telugu, English) and two contractors (Raju, Suresh).
- **Not legal proof.** It is a dated, shared record that makes disputes visible.
- **Speech** needs Chrome or Edge with internet. Telugu voices are often missing on Windows, in which case replies show on screen.
