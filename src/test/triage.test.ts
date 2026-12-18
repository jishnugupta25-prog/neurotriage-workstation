import { describe, expect, it } from "vitest";
import { activationEstimate, formatElapsed, needsManualReview, needsTriageTimer, priorityFor, thrombolysisWindow, topClass, verificationStatus } from "@/lib/triage";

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

describe("verification status", () => {
  it("is Pending until verified, Confirmed on agreement, Amended on override", () => {
    expect(verificationStatus("Normal", null)).toBe("Pending");
    expect(verificationStatus("Normal", "Normal")).toBe("Confirmed");
    expect(verificationStatus("Normal", "Ischemic Stroke")).toBe("Amended");
  });
});

describe("triage timer", () => {
  it("runs only for STAT / CRITICAL and URGENT", () => {
    expect(needsTriageTimer("STAT / CRITICAL")).toBe(true);
    expect(needsTriageTimer("URGENT")).toBe(true);
    expect(needsTriageTimer("ROUTINE")).toBe(false);
  });
  it("formats elapsed time as HH:MM:SS", () => {
    expect(formatElapsed((14 * 60 + 22) * 1000)).toBe("00:14:22");
    expect(formatElapsed(101 * 3600 * 1000 + 5000)).toBe("101:00:05");
  });
  it("flags the 4.5-hour thrombolytic window", () => {
    const h = 3600 * 1000;
    expect(thrombolysisWindow(0, 4.5 * h)).toEqual({ elapsedMs: 4.5 * h, inside: true, remainingMs: 0 });
    expect(thrombolysisWindow(0, 4.5 * h + 1000).inside).toBe(false);
    expect(thrombolysisWindow(0, 2 * h).remainingMs).toBe(2.5 * h);
  });
});

describe("Grad-CAM region estimate", () => {
  const w = 10, h = 10;
  const gray = new Float32Array(w * h).fill(100);
  it("reports the hemisphere and the bounding-box share of the head", () => {
    const heat = new Float32Array(w * h);
    // 2 x 3 hot block on the image right = patient left
    for (const [x, y] of [[7, 2], [8, 2], [7, 3], [8, 3], [7, 4], [8, 4]] as const) heat[y * w + x] = 1;
    heat[0] = 0.4; // below 50% of peak, ignored
    expect(activationEstimate(gray, heat, w, h)).toEqual({ found: true, hemisphere: "Left Cerebral Hemisphere", roiPercent: 6, peakActivation: 1 });
    const mirrored = new Float32Array(w * h);
    mirrored[3 * w + 1] = 0.9;
    expect(activationEstimate(gray, mirrored, w, h).hemisphere).toBe("Right Cerebral Hemisphere");
  });
  it("finds nothing when activation is diffuse", () => {
    expect(activationEstimate(gray, new Float32Array(w * h).fill(0.3), w, h).found).toBe(false);
  });
});
