import { describe, expect, it } from "vitest";
import { nextTheme, resolveTheme } from "@/lib/theme";

describe("theme choice", () => {
  it("starts dark unless the visitor saved light", () => {
    expect(resolveTheme(null)).toBe("dark");
    expect(resolveTheme("something-else")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
  });
  it("toggles between dark and light", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });
});
