import { describe, expect, it } from "vitest";
import { QUOTES, nextQuoteStart, quoteFor } from "@/lib/quotes";

describe("rotating quotes", () => {
  it("every section gets a different quote than on the previous visit", () => {
    for (let last = 0; last < QUOTES.length; last++) {
      for (const rand of [0, 0.25, 0.5, 0.75, 0.999999]) {
        const next = nextQuoteStart(last, QUOTES.length, rand);
        expect(next).not.toBe(last);
        for (let section = 0; section < 5; section++) {
          expect(quoteFor(next, section)).not.toBe(quoteFor(last, section));
        }
      }
    }
  });

  it("the five sections never share a quote on one visit", () => {
    for (let start = 0; start < QUOTES.length; start++) {
      const shown = [0, 1, 2, 3, 4].map((s) => quoteFor(start, s).text);
      expect(new Set(shown).size).toBe(5);
    }
  });

  it("picks a valid start on the first visit or with a bad saved value", () => {
    for (const last of [null, -1, 99, Number.NaN]) {
      const next = nextQuoteStart(last, QUOTES.length, 0.999999);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(QUOTES.length);
    }
  });
});
