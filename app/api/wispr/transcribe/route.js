import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionUser } from "@/lib/session";
import { listContractors } from "@/lib/ledger";
import { transcribe, allow, wisprEnabled } from "@/lib/wispr";

export const dynamic = "force-dynamic";

// POST { audio: base64 16 kHz WAV, lang: "hi" | "te" | "en" } -> { text }
export async function POST(req) {
  if (!wisprEnabled()) return NextResponse.json({ error: "disabled" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allow(ip)) return NextResponse.json({ error: "slow down" }, { status: 429 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });

  // For a logged-in worker, the contractor names help Wispr spell them right. Nothing else is sent.
  const me = await sessionUser();
  const dictionary = me?.role === "worker" ? listContractors(getDb()).map((c) => c.name) : [];
  const r = await transcribe({ audio: body.audio, lang: body.lang, dictionary });
  if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 502 });
  return NextResponse.json({ text: r.text });
}
