// First Sarvam call: node --env-file=.env scripts/sarvam-first-call.mjs
import { SarvamAIClient } from "sarvamai";

const key = process.env.SARVAM_API_KEY;
if (!key) { console.error("SARVAM_API_KEY is not set in .env"); process.exit(1); }

const client = new SarvamAIClient({ apiSubscriptionKey: key });
const res = await client.chat.completionsV2({
  model: "sarvam-105b",
  max_tokens: 2000,
  messages: [{ role: "user", content: "मैं कैसे काम कर रहा हूँ? एक वाक्य में जवाब दो।" }],
});
console.log(String(res.choices[0].message.content ?? "").trim() || "(no answer; finish_reason=" + res.choices[0].finish_reason + ")");
