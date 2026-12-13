import { NextResponse } from "next/server";
import { wisprEnabled } from "@/lib/wispr";

export const dynamic = "force-dynamic";

// Tells the browser whether Wispr Flow is configured (never the key itself).
export async function GET() {
  return NextResponse.json({ enabled: wisprEnabled() });
}
