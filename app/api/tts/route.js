import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Natural Telugu / Hindi speech from Sarvam's Bulbul voices (the browser's built-in Telugu voice is poor).
// POST { text, lang: "te" | "hi" | "en" } -> audio/wav. 503 when no SARVAM_API_KEY, so the app falls back to the browser voice.
const CODE = { te: "te-IN", hi: "hi-IN", en: "en-IN" };
const SPEAKER = { te: "kavya", hi: "ritu", en: "ritu" };
const cache = new Map(); // text -> wav bytes, so repeated prompts cost nothing

export async function POST(req) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return NextResponse.json({ error: "tts off" }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const lang = CODE[body.lang] ? body.lang : "en";
  const text = String(body.text ?? "").trim().slice(0, 500);
  if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });

  const id = `${lang}|${text}`;
  let wav = cache.get(id);
  if (!wav) {
    try {
      const res = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: { "content-type": "application/json", "api-subscription-key": key },
        body: JSON.stringify({
          text, language_code: CODE[lang], model: "bulbul:v3", speaker: process.env.TTS_SPEAKER || SPEAKER[lang],
          pace: 0.95, speech_sample_rate: 22050, output_audio_codec: "wav",
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return NextResponse.json({ error: "tts failed" }, { status: 502 });
      const data = await res.json();
      if (!data.audios?.length) return NextResponse.json({ error: "no audio" }, { status: 502 });
      wav = Buffer.from(data.audios.join(""), "base64");
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      cache.set(id, wav);
    } catch {
      return NextResponse.json({ error: "tts failed" }, { status: 502 });
    }
  }
  return new NextResponse(wav, { headers: { "content-type": "audio/wav", "cache-control": "private, max-age=3600" } });
}
