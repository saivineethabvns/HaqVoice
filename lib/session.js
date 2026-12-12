// Server-only helpers: who is logged in (from the signed cookie)?
import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession } from "./auth.js";

/** { role: "worker" | "contractor", id } or null */
export async function sessionUser() {
  const jar = await cookies();
  return readSession(jar.get(SESSION_COOKIE)?.value);
}

export async function sessionWorkerId() {
  const u = await sessionUser();
  return u?.role === "worker" ? u.id : null;
}

export async function sessionContractorId() {
  const u = await sessionUser();
  return u?.role === "contractor" ? u.id : null;
}
