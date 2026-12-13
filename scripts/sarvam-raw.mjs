const body = (extra) => ({ model: "sarvam-105b", max_tokens: 1500, messages: [{ role: "system", content: "Use the tool to answer." }, { role: "user", content: "how much does Raju owe me?" }], tools: [{ type: "function", function: { name: "get_balance", description: "Balance owed to the worker", parameters: { type: "object", properties: {} } } }], ...extra });
for (const [label, extra] of [["auto tools", { tool_choice: "auto" }], ["no tool_choice", {}]]) {
  const t0 = Date.now();
  const r = await fetch("https://api.sarvam.ai/v2/chat/completions", { method: "POST", headers: { "content-type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY }, body: JSON.stringify(body(extra)), signal: AbortSignal.timeout(120000) }).catch((e) => ({ ok: false, status: e.name, text: async () => e.message }));
  const text = await r.text();
  console.log(label, "status", r.status, ((Date.now() - t0) / 1000).toFixed(1) + "s", text.slice(0, 400).replace(/\s+/g, " "));
}
