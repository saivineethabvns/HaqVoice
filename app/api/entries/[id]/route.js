import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { resolveEntry } from "@/lib/ledger";

export const dynamic = "force-dynamic";

// PATCH { status: 'confirmed' | 'disputed', reason?, contractorId }
export async function PATCH(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  const result = resolveEntry(getDb(), id, { status: body.status, reason: body.reason, contractorId: body.contractorId });
  if (!result.ok) {
    const status = result.notFound ? 404 : result.forbidden ? 403 : 400;
    return NextResponse.json({ errors: result.errors }, { status });
  }
  return NextResponse.json({ ok: true });
}
