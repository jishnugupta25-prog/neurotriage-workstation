import { describe, expect, it } from "vitest";
import { canAcquireScans } from "@/lib/portal-access";

describe("portal scan acquisition access", () => {
  it("allows a patient to upload scans and run triage", () => {
    expect(canAcquireScans("patient")).toBe(true);
  });

  it("denies scan upload and triage to staff", () => {
    expect(canAcquireScans("staff")).toBe(false);
  });
});
