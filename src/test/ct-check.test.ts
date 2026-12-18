import { describe, expect, it } from "vitest";
import { NOT_CT_MESSAGE, checkDicom, checkPixels, checkVerdict, scanFileKind } from "@/lib/ct-check";

function image(w: number, h: number, pixel: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = pixel(x, y);
    data.set([r, g, b, 255], (y * w + x) * 4);
  }
  return data;
}

function dicom(modality: string) {
  const bytes = new Uint8Array(200);
  bytes.set([0x44, 0x49, 0x43, 0x4d], 128); // "DICM"
  bytes.set([0x08, 0x00, 0x60, 0x00, 0x43, 0x53, 0x02, 0x00, modality.charCodeAt(0), modality.charCodeAt(1)], 140);
  return bytes;
}

describe("only CT scans are accepted", () => {
  it("accepts only .dcm, .png and .jpg files", () => {
    expect(scanFileKind("head.DCM")).toBe("dicom");
    expect(scanFileKind("slice.jpeg")).toBe("image");
    expect(scanFileKind("study.zip")).toBe("unsupported");
    expect(scanFileKind("notes.pdf")).toBe("unsupported");
  });

  it("rejects a colour photo", () => {
    const photo = image(32, 32, (x, y) => [200, 40 + x * 3, 30 + y]);
    expect(checkPixels(photo, 32, 32)).toEqual({ ok: false, reason: NOT_CT_MESSAGE });
  });

  it("rejects a bright grayscale document", () => {
    const page = image(32, 32, () => [240, 240, 240]);
    expect(checkPixels(page, 32, 32).ok).toBe(false);
  });

  it("lets a grayscale slice on a dark background through to the detailed check", () => {
    const slice = image(32, 32, (x, y) => (Math.hypot(x - 16, y - 16) < 11 ? [120, 120, 120] : [0, 0, 0]));
    expect(checkPixels(slice, 32, 32)).toEqual({ ok: true });
  });

  it("accepts a DICOM file only when its modality is CT", () => {
    expect(checkDicom(dicom("CT"))).toEqual({ ok: true });
    expect(checkDicom(dicom("MR"))).toEqual({ ok: false, reason: NOT_CT_MESSAGE });
    expect(checkDicom(new Uint8Array(300)).ok).toBe(false);
  });

  it("rejects when the detailed check says it is not a head CT, is unsure, or could not run", () => {
    expect(checkVerdict({ isHeadCt: true, confidence: 0.9 })).toEqual({ ok: true });
    expect(checkVerdict({ isHeadCt: false, confidence: 0.95 })).toEqual({ ok: false, reason: NOT_CT_MESSAGE });
    expect(checkVerdict({ isHeadCt: true, confidence: 0.4 }).ok).toBe(false);
    expect(checkVerdict(null).ok).toBe(false);
  });
});
