import { describe, expect, it } from "vitest";
import { canAcquireScans, patientCode } from "@/lib/portal-access";

describe("portal scan acquisition access", () => {
  it("allows a patient to upload scans and run triage", () => {
    expect(canAcquireScans("patient")).toBe(true);
  });

  it("denies scan upload and triage to staff", () => {
    expect(canAcquireScans("staff")).toBe(false);
  });
});

describe("automatic patient ID", () => {
  it("gives each account one fixed ID and different accounts different IDs", () => {
    const a = "3f2a9c1e-7b4d-4e21-9a10-5c6d7e8f9a0b";
    expect(patientCode(a)).toBe("NT-PT-3F2A9C1E7B");
    expect(patientCode(a)).toBe(patientCode(a));
    expect(patientCode("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")).not.toBe(patientCode(a));
  });
});
