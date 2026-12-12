import { describe, expect, it } from "vitest";
import { needsManualReview, priorityFor, topClass } from "@/lib/triage";

describe("triage rules", () => {
  it("maps class to priority", () => {
    expect(priorityFor("Hemorrhagic Stroke")).toBe("STAT / CRITICAL");
    expect(priorityFor("Ischemic Stroke")).toBe("URGENT");
    expect(priorityFor("Normal")).toBe("ROUTINE");
  });
  it("flags uncertainty > 0.12 or confidence < 70%", () => {
    expect(needsManualReview(0.9, 0.13)).toBe(true);
    expect(needsManualReview(0.69, 0.05)).toBe(true);
    expect(needsManualReview(0.9, 0.12)).toBe(false);
  });
  it("picks top class", () => {
    expect(topClass({ Normal: 0.1, "Ischemic Stroke": 0.7, "Hemorrhagic Stroke": 0.2 }).cls).toBe("Ischemic Stroke");
  });
});
