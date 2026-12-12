"use client";

// The logged-in worker (server session cookie) and their ledger, shared by Home, My records and My wages.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const Ctx = createContext(null);
const OPEN_PATHS = ["/login", "/contractor", "/confirm"];

export function WorkerProvider({ children }) {
  const router = useRouter();
  const path = usePathname();
  const [workers, setWorkers] = useState([]);
  const [worker, setWorker] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [ready, setReady] = useState(false);
  const workerId = worker?.id ?? null;

  useEffect(() => {
    Promise.all([fetch("/api/people").then((r) => r.json()), fetch("/api/auth/me").then((r) => r.json())])
      .then(([p, me]) => { setWorkers(p.workers); setWorker(me.worker); })
      .catch(() => {})
      .finally(() => setAuthReady(true));
  }, []);

  // Logged-out visitors go to the login screen (contractor and confirmation links stay open).
  useEffect(() => {
    if (authReady && !worker && !OPEN_PATHS.some((p) => path.startsWith(p))) router.replace("/login");
  }, [authReady, worker, path, router]);

  const login = useCallback(async (id, pin) => {
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workerId: id, pin }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) { setWorker(d.worker); return { ok: true, worker: d.worker }; }
    return { ok: false, locked: res.status === 429 };
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setWorker(null);
    setEntries([]);
    setSummary(null);
    setReady(false);
    router.replace("/login");
  }, [router]);

  const refresh = useCallback(async (id = workerId) => {
    if (!id) return;
    const res = await fetch(`/api/entries?workerId=${id}`);
    if (res.status === 401) { setWorker(null); return; }
    const d = await res.json();
    setEntries(d.entries);
    setSummary(d.summary);
    setReady(true);
  }, [workerId]);

  useEffect(() => { setReady(false); refresh(workerId); }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(
    () => ({ workers, workerId, worker, authReady, login, logout, entries, summary, setSummary, refresh, ready }),
    [workers, workerId, worker, authReady, login, logout, entries, summary, refresh, ready]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useWorker = () => useContext(Ctx);
