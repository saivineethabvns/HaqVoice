import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionUser } from "@/lib/session";
import { listEntries } from "@/lib/ledger";
import { buildInsights, buildContractorInsights } from "@/lib/insights";

export const dynamic = "force-dynamic";

// Insights for the logged-in account only; the account comes from the session cookie.
export async function GET() {
  const me = await sessionUser();
  if (!me) return NextResponse.json({ error: "login required" }, { status: 401 });
  const db = getDb();
  if (me.role === "contractor") {
    return NextResponse.json({ role: "contractor", ...buildContractorInsights(listEntries(db, { contractorId: me.id })) });
  }
  const w = db.prepare("SELECT daily_rate AS dailyRate FROM workers WHERE id = ?").get(me.id);
  return NextResponse.json({ role: "worker", ...buildInsights(listEntries(db, { workerId: me.id }), new Date(), { dailyRate: w?.dailyRate ?? 0 }) });
}
