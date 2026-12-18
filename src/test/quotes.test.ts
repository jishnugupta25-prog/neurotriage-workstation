import { describe, expect, it } from "vitest";
import { QUOTES, nextQuoteStart, quoteFor } from "@/lib/quotes";
import { PHOTOS_PER_SECTION, SECTION_PHOTOS, SIGN_IN_PHOTOS, sectionPhoto, type SectionName } from "@/lib/section-photos";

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

describe("rotating photos", () => {
  const sections = Object.keys(SECTION_PHOTOS) as SectionName[];

  it("every section shows a different photo than on the previous visit", () => {
    for (let last = 0; last < PHOTOS_PER_SECTION; last++) {
      for (const rand of [0, 0.5, 0.999999]) {
        const next = nextQuoteStart(last, PHOTOS_PER_SECTION, rand);
        for (const section of sections) {
          expect(sectionPhoto(section, next).url).not.toBe(sectionPhoto(section, last).url);
        }
      }
    }
  });

  it("every section has the same number of photos", () => {
    for (const section of sections) expect(SECTION_PHOTOS[section].length).toBe(PHOTOS_PER_SECTION);
  });

  it("the sign-in screen starts on a different photo than on the previous visit", () => {
    for (let last = 0; last < SIGN_IN_PHOTOS.length; last++) {
      const next = nextQuoteStart(last, SIGN_IN_PHOTOS.length, 0.5);
      expect(SIGN_IN_PHOTOS[next]?.url).not.toBe(SIGN_IN_PHOTOS[last]?.url);
    }
  });
});
