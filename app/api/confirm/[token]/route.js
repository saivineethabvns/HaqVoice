import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getLink, respondViaToken } from "@/lib/ledger";

export const dynamic = "force-dynamic";

// GET: what the contractor sees. Only the entry itself, nothing about the worker's other records.
export async function GET(_req, { params }) {
  const { token } = await params;
  const link = getLink(getDb(), token);
  if (!link) return NextResponse.json({ state: "invalid" }, { status: 404 });
  const e = link.entry;
  return NextResponse.json({
    state: link.state,
    expiresAt: link.expiresAt,
    entry: {
      workerName: e.workerName, contractorName: e.contractorName, kind: e.kind, date: e.date, days: e.days,
      hours: e.hours, rate: e.rate, amount: e.amount, isAdvance: e.isAdvance, status: e.status, disputeReason: e.disputeReason, locLat: e.locLat, locLng: e.locLng, locAccuracy: e.locAccuracy,
    },
  });
}

// POST { status: 'confirmed' | 'disputed', reason? }
export async function POST(req, { params }) {
  const { token } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  const result = respondViaToken(getDb(), token, body);
  if (!result.ok) {
    const status = result.notFound ? 404 : result.expired ? 410 : result.answered ? 409 : 400;
    return NextResponse.json({ errors: result.errors, expired: !!result.expired, answered: !!result.answered }, { status });
  }
  return NextResponse.json({ ok: true });
}
