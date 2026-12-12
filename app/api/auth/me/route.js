import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ role: null, user: null });
  const db = getDb();
  const user = s.role === "worker"
    ? db.prepare("SELECT id, name, daily_rate AS dailyRate, language FROM workers WHERE id = ?").get(s.id)
    : db.prepare("SELECT id, name, site FROM contractors WHERE id = ?").get(s.id);
  return NextResponse.json(user ? { role: s.role, user } : { role: null, user: null });
}
