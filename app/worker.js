"use client";

// The signed-in worker (demo: chosen from a list) and their ledger, shared by Home, My records and My wages.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const Ctx = createContext(null);

export function WorkerProvider({ children }) {
  const [workers, setWorkers] = useState([]);
  const [workerId, setWorkerIdState] = useState(null);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch("/api/people").then((r) => r.json()).then((d) => {
      setWorkers(d.workers);
      let saved = null;
      try { saved = Number(localStorage.getItem("haqvoice-worker")); } catch { /* storage may be blocked */ }
      setWorkerIdState((d.workers.find((w) => w.id === saved) ?? d.workers[0])?.id ?? null);
    }).catch(() => {});
  }, []);

  const setWorkerId = useCallback((id) => {
    setWorkerIdState(id);
    try { localStorage.setItem("haqvoice-worker", String(id)); } catch { /* ignore */ }
  }, []);

  const refresh = useCallback(async (id = workerId) => {
    if (!id) return;
    const d = await fetch(`/api/entries?workerId=${id}`).then((r) => r.json());
    setEntries(d.entries);
    setSummary(d.summary);
    setReady(true);
  }, [workerId]);

  useEffect(() => { setReady(false); refresh(workerId); }, [workerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const worker = workers.find((w) => w.id === workerId) ?? null;
  const value = useMemo(
    () => ({ workers, workerId, setWorkerId, worker, entries, summary, setSummary, refresh, ready }),
    [workers, workerId, setWorkerId, worker, entries, summary, refresh, ready]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useWorker = () => useContext(Ctx);
