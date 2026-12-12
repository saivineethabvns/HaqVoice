// Server-only helper: which worker is logged in (from the signed cookie)?
import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession } from "./auth.js";

export async function sessionWorkerId() {
  const jar = await cookies();
  return readSession(jar.get(SESSION_COOKIE)?.value);
}
