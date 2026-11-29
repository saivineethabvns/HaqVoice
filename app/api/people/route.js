import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { listWorkers, listContractors } from "@/lib/ledger";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  return NextResponse.json({ workers: listWorkers(db), contractors: listContractors(db) });
}
