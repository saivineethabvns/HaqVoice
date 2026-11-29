import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createLink } from "@/lib/ledger";

export const dynamic = "force-dynamic";

// POST: the worker agreed to send a confirmation link. Valid for 7 days; one link per pending entry.
export async function POST(_req, { params }) {
  const { id } = await params;
  const result = createLink(getDb(), id);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: result.notFound ? 404 : 400 });
  return NextResponse.json({ token: result.token, path: `/confirm/${result.token}`, expiresAt: result.expiresAt });
}
