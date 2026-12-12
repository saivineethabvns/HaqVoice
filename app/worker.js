"use client";

// The logged-in account (worker or contractor, from the server session cookie) and, for workers, their ledger.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const Ctx = createContext(null);
const PUBLIC_PATHS = ["/login", "/signup", "/confirm"];

async function postJson(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

export function WorkerProvider({ children }) {
  const router = useRouter();
  const path = usePathname();
  const [role, setRole] = useState(null); // "worker" | "contractor" | null
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [ready, setReady] = useState(false);
  const worker = role === "worker" ? user : null;
  const contractor = role === "contractor" ? user : null;
  const workerId = worker?.id ?? null;

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json())
      .then((me) => { setRole(me.role); setUser(me.user); })
      .catch(() => {})
      .finally(() => setAuthReady(true));
  }, []);

  // Send each visitor where they belong: logged out -> login; contractor -> contractor page; worker -> worker pages.
  useEffect(() => {
    if (!authReady) return;
    const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));
    if (!role && !isPublic) router.replace("/login");
    else if (role === "contractor" && !path.startsWith("/contractor") && !path.startsWith("/confirm")) router.replace("/contractor");
    else if (role === "worker" && path.startsWith("/contractor")) router.replace("/");
  }, [authReady, role, path, router]);

  const accept = (data) => { setRole(data.role); setUser(data.user); };

  const login = useCallback(async (phone, password) => {
    const r = await postJson("/api/auth/login", { phone, password });
    if (r.ok) { accept(r.data); return { ok: true, ...r.data }; }
    return { ok: false, error: r.data.error ?? "network", locked: r.status === 429 };
  }, []);

  const register = useCallback(async (payload) => {
    const r = await postJson("/api/auth/register", payload);
    if (r.ok) { accept(r.data); return { ok: true, ...r.data }; }
    return { ok: false, error: r.data.error ?? "network", fields: r.data.fields ?? [] };
  }, []);

  const logout = useCallback(async () => {
    await postJson("/api/auth/logout").catch(() => {});
    setRole(null);
    setUser(null);
    setEntries([]);
    setSummary(null);
    setReady(false);
    router.replace("/login");
  }, [router]);

  const refresh = useCallback(async () => {
    if (role !== "worker") return;
    const res = await fetch("/api/entries");
    if (res.status === 401) { setRole(null); setUser(null); return; }
    const d = await res.json();
    setEntries(d.entries);
    setSummary(d.summary);
    setReady(true);
  }, [role]);

  useEffect(() => { setReady(false); refresh(); }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(
    () => ({ role, user, worker, contractor, workerId, authReady, login, register, logout, entries, summary, setSummary, refresh, ready }),
    [role, user, worker, contractor, workerId, authReady, login, register, logout, entries, summary, refresh, ready]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useWorker = () => useContext(Ctx);
