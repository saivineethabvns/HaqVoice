import { NextResponse } from "next/server";
import { navigateWithLlm } from "@/lib/navllm";
import { sessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// POST { text } -> { nav } : what the spoken command means, or { nav: null }.
export async function POST(req) {
  if (!(await sessionUser())) return NextResponse.json({ error: "login required" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  return NextResponse.json({ nav: await navigateWithLlm(String(body.text ?? "").slice(0, 300)) });
}
