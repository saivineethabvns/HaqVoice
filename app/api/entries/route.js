import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { addEntry, listEntries, summarise } from "@/lib/ledger";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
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
  const result = addEntry(getDb(), body);
  if (!result.ok) {
    return NextResponse.json({ errors: result.errors, duplicateOf: result.duplicateOf }, { status: result.errors[0] === "duplicate" ? 409 : 400 });
  }
  return NextResponse.json({ id: result.id }, { status: 201 });
}
