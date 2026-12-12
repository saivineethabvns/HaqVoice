import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { sessionWorkerId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const id = await sessionWorkerId();
  const worker = id ? getDb().prepare("SELECT id, name, daily_rate AS dailyRate, language FROM workers WHERE id = ?").get(id) : null;
  return NextResponse.json({ worker: worker ?? null });
}
