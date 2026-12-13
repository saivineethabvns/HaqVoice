import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Cheap "are you up?" check for an uptime pinger, so the free host never goes to sleep.
export function GET() {
  return NextResponse.json({ ok: true });
}
