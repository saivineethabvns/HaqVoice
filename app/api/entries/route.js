import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionUser } from "@/lib/session";
import { addEntry, listEntries, summarise } from "@/lib/ledger";

export const dynamic = "force-dynamic";

// GET: a worker gets their own ledger; a contractor gets the entries addressed to them.
// The account comes from the session cookie, never from a client-supplied id.
export async function GET(req) {
  const me = await sessionUser();
  if (!me) return NextResponse.json({ error: "login required" }, { status: 401 });
  const status = new URL(req.url).searchParams.get("status");
  const db = getDb();
  if (me.role === "worker") {
    return NextResponse.json({ entries: listEntries(db, { workerId: me.id, status }), summary: summarise(db, me.id) });
  }
  return NextResponse.json({ entries: listEntries(db, { contractorId: me.id, status }), summary: null });
}

export async function POST(req) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  const me = await sessionUser();
  if (!me || me.role !== "worker") return NextResponse.json({ error: "login required" }, { status: 401 });
  const result = addEntry(getDb(), { ...body, workerId: me.id });
  if (!result.ok) {
    return NextResponse.json({ errors: result.errors, duplicateOf: result.duplicateOf }, { status: result.errors[0] === "duplicate" ? 409 : 400 });
  }
  return NextResponse.json({ id: result.id }, { status: 201 });
}
