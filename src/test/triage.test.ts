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

import { analyzeArrays } from "@/lib/triage";
describe("image analysis", () => {
  it("localizes a hotspot on image-left as patient right", () => {
    const w = 100, h = 100, gray = new Float32Array(w * h).fill(100), heat = new Float32Array(w * h);
    for (let y = 40; y < 50; y++) for (let x = 20; x < 30; x++) { heat[y * w + x] = 1; gray[y * w + x] = 220; }
    const a = analyzeArrays(gray, heat, w, h, 1, 5, 3, "hyper");
    expect(a.side).toBe("Right");
    expect(a.areaMm2).toBe(100);
    expect(a.axesMm).toEqual([10, 10]);
    expect(a.deltaHu).toBeGreaterThan(0);
  });
  it("reports no hotspot for flat heat", () => {
    const a = analyzeArrays(new Float32Array(100), new Float32Array(100).fill(0.1), 10, 10, 1, 5);
    expect(a.hotspotFound).toBe(false);
  });
});
