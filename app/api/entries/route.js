import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionWorkerId } from "@/lib/session";
import { addEntry, listEntries, summarise } from "@/lib/ledger";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const contractorOnly = searchParams.get("workerId") === null; // contractor dashboard lists by contractor/status
  const me = await sessionWorkerId();
  // A worker only ever sees their own ledger. The contractor view (no workerId) is unchanged.
  if (!contractorOnly && (!me || Number(searchParams.get("workerId")) !== me)) return NextResponse.json({ error: "login required" }, { status: 401 });
  const workerId = searchParams.get("workerId");
  const contractorId = searchParams.get("contractorId");
  const status = searchParams.get("status");
  const db = getDb();
  const entries = listEntries(db, { workerId, contractorId, status });
  return NextResponse.json({ entries, summary: workerId ? summarise(db, workerId) : null });
}

export async function POST(req) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  const me = await sessionWorkerId();
  if (!me) return NextResponse.json({ error: "login required" }, { status: 401 });
  const result = addEntry(getDb(), { ...body, workerId: me }); // the logged-in worker, never a client-supplied id
  if (!result.ok) {
    return NextResponse.json({ errors: result.errors, duplicateOf: result.duplicateOf }, { status: result.errors[0] === "duplicate" ? 409 : 400 });
  }
  return NextResponse.json({ id: result.id }, { status: 201 });
}
