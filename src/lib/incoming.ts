import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { onFsChange, touches } from "./fsEvents";

// Commits on the remote that are not pulled yet: a background fetch keeps the behind count
// true, and git status reads it. Shared by every tab: a project is fetched once per period.

const FETCH_EVERY = 3 * 60 * 1000;
const lastFetch = new Map<string, number>();
const fetching = new Map<string, Promise<boolean>>();

function fetchOnce(path: string): Promise<boolean> {
  const running = fetching.get(path);
  if (running) return running;
  if (Date.now() - (lastFetch.get(path) ?? 0) < FETCH_EVERY - 5000) return Promise.resolve(true);
  const p = api.gitFetch(path).catch(() => false).finally(() => {
    lastFetch.set(path, Date.now());
    fetching.delete(path);
  });
  fetching.set(path, p);
  return p;
}

export interface Incoming {
  /** Commits to pull, by project path. */
  behind: Record<string, number>;
  total: number;
  /** A fetch is running. */
  checking: boolean;
}

/** The incoming commits of these projects, while `on` (the tab is open). */
export function useIncoming(paths: string[], on: boolean): Incoming {
  const [behind, setBehind] = useState<Record<string, number>>({});
  const [checking, setChecking] = useState(false);
  const key = paths.join("\n");
  const pathsRef = useRef(paths);
  pathsRef.current = paths;

  useEffect(() => {
    let gone = false;
    let timer = 0;
    const read = async () => {
      const list = pathsRef.current;
      const counts = await Promise.all(list.map((p) => api.gitStatus(p).then((s) => (s.repo ? s.behind : 0), () => 0)));
      if (!gone) setBehind(Object.fromEntries(list.map((p, i) => [p, counts[i]])));
    };
    // A pull, a fetch from the terminal, a checkout: .git changes, the count is read again.
    const soon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(read, 400);
    };
    read();
    const off = onFsChange((changed) => pathsRef.current.some((p) => touches(changed, p)) && soon());
    if (!on) return () => {
      gone = true;
      clearTimeout(timer);
      off();
    };
    const fetchAll = async () => {
      setChecking(true);
      await Promise.all(pathsRef.current.map(fetchOnce));
      if (!gone) {
        setChecking(false);
        read();
      }
    };
    fetchAll();
    const every = setInterval(fetchAll, FETCH_EVERY);
    return () => {
      gone = true;
      clearTimeout(timer);
      clearInterval(every);
      off();
    };
  }, [key, on]);

  const total = Object.values(behind).reduce((a, b) => a + b, 0);
  return { behind, total, checking };
}
