import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionWorkerId } from "@/lib/session";
import { createLink } from "@/lib/ledger";

export const dynamic = "force-dynamic";

// POST: the worker agreed to send a confirmation link. Valid for 7 days; one link per pending entry.
export async function POST(_req, { params }) {
  const { id } = await params;
  const me = await sessionWorkerId();
  const owner = getDb().prepare("SELECT worker_id FROM entries WHERE id = ?").get(Number(id));
  if (!me || !owner || owner.worker_id !== me) return NextResponse.json({ error: "login required" }, { status: 401 });
  const result = createLink(getDb(), id);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: result.notFound ? 404 : 400 });
  return NextResponse.json({ token: result.token, path: `/confirm/${result.token}`, expiresAt: result.expiresAt });
}
