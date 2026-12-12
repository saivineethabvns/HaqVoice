# HaqVoice

A voice-first, two-sided wage record for daily-wage construction workers in India. A worker says, in Hindi, Telugu, English or any Indian language (here considered only Telugu, Hindi, English), what they did and what they are owed. HaqVoice reads it back and saves it as **pending**. With the worker's consent, the contractor opens a link (valid 7 days) and **confirms or disputes** each entry. Silence is never agreement.

Scaler × Wispr Flow hackathon, Round 2. \
Theme: Livelihoods and small business.

## Run it

```bash
npm install && npm run dev
# open http://localhost:3000 (use Chrome or Edge for voice)
```

Accounts: sign up with a mobile number and password (worker or contractor). Demo accounts, password `haqvoice1`: workers 9000000001 (Hindi), 9000000002 (Telugu), 9000000003 (English); contractors 9100000001 (Raju), 9100000002 (Suresh).

Tests: `npm test`. An OpenAI key is optional (`OPENAI_API_KEY`); without it the rule-based parser still works. Hosted deploy: see `render.yaml` (Render, uses the Dockerfile).

## How it works

- **Speech:** browser Web Speech API (`hi-IN`, `te-IN`, `en-IN`).
- **Understanding:** rule-based parser in [lib/parser.js](lib/parser.js). A missing value is asked for, never guessed.
- **Conversation:** [lib/dialog.js](lib/dialog.js). One question at a time, voice corrections ("nahi, 900"), and a check when the recogniser is unsure between numbers (800 or 1800).
- **Storage:** SQLite (`better-sqlite3`), with an event log of every action.
- **App:** Next.js (App Router) in one Docker container on port 3000.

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
