import { useEffect, useState } from "react";
import { QUOTES, nextQuoteStart } from "@/lib/quotes";
import { PHOTOS_PER_SECTION } from "@/lib/section-photos";

// Chosen once per page load (only ever set in the browser), so a repeated effect cannot pick twice.
const chosen = new Map<string, number>();

/**
 * Picks this visit's starting position among `total` items once per page load; null until the browser has chosen.
 * It always differs from the position used on the previous reload or sign-in on this device.
 */
export function useVisitStart(key: string, total: number): number | null {
  const [start, setStart] = useState<number | null>(null);
  useEffect(() => {
    // Leaving the screen (sign-in or sign-out) clears the choice, so the next visit picks again.
    // Deferred so an immediate re-run of this effect still reuses the same choice.
    const forget = () => { window.setTimeout(() => { chosen.delete(key); }, 0); };
    const kept = chosen.get(key);
    if (kept !== undefined) { setStart(kept); return forget; }
    let last: number | null = null;
    try {
      const saved = window.localStorage.getItem(key);
      last = saved === null ? null : Number(saved);
    } catch { /* storage unavailable: still pick at random */ }
    const next = nextQuoteStart(last, total, Math.random());
    try { window.localStorage.setItem(key, String(next)); } catch { /* ignore */ }
    chosen.set(key, next);
    setStart(next);
    return forget;
  }, [key, total]);
  return start;
}

/** This visit's quotes. */
export const useQuoteStart = (): number | null => useVisitStart("nt-quote-start", QUOTES.length);

/** This visit's section photos. */
export const usePhotoStart = (): number | null => useVisitStart("nt-photo-start", PHOTOS_PER_SECTION);
