import { useEffect, useState } from "react";
import { QUOTES, nextQuoteStart } from "@/lib/quotes";

const KEY = "nt-quote-start";

// Chosen once per page load (only ever set in the browser), so a repeated effect cannot pick twice.
let chosen: number | null = null;

/** Picks this visit's quotes once per page load; null until the browser has chosen. */
export function useQuoteStart(): number | null {
  const [start, setStart] = useState<number | null>(null);
  useEffect(() => {
    // Leaving the portal (sign-out) clears the choice, so the next sign-in picks again.
    // Deferred so an immediate re-run of this effect still reuses the same choice.
    const forget = () => { window.setTimeout(() => { chosen = null; }, 0); };
    if (chosen !== null) { setStart(chosen); return forget; }
    let last: number | null = null;
    try {
      const saved = window.localStorage.getItem(KEY);
      last = saved === null ? null : Number(saved);
    } catch { /* storage unavailable: still pick at random */ }
    const next = nextQuoteStart(last, QUOTES.length, Math.random());
    try { window.localStorage.setItem(KEY, String(next)); } catch { /* ignore */ }
    chosen = next;
    setStart(next);
    return forget;
  }, []);
  return start;
}
