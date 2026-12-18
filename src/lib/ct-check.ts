// Rules that decide whether an uploaded file may be analysed as a CT scan.
// Pure helpers (tested); the browser wiring lives in src/hooks/use-ct-upload.ts.

export type CtCheck = { ok: true } | { ok: false; reason: string };

export const NOT_CT_MESSAGE = "This file was rejected because it is not a head CT scan. Please upload a CT scan image.";
export const CT_FILE_TYPES = [".dcm", ".png", ".jpg", ".jpeg"] as const;
export const MAX_SCAN_BYTES = 25 * 1024 * 1024;

export type ScanFileKind = "dicom" | "image" | "unsupported";

export function scanFileKind(name: string): ScanFileKind {
  const lower = name.toLowerCase();
  if (lower.endsWith(".dcm")) return "dicom";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image";
  return "unsupported";
}

/** Reads the Modality tag (0008,0060) from a DICOM file's header bytes; null when the file is not DICOM. */
export function dicomModality(bytes: Uint8Array): string | null {
  if (bytes.length < 140) return null;
  if (String.fromCharCode(bytes[128] ?? 0, bytes[129] ?? 0, bytes[130] ?? 0, bytes[131] ?? 0) !== "DICM") return null;
  const end = Math.min(bytes.length - 12, 64 * 1024);
  for (let i = 132; i < end; i++) {
    if (bytes[i] !== 0x08 || bytes[i + 1] !== 0x00 || bytes[i + 2] !== 0x60 || bytes[i + 3] !== 0x00) continue;
    const explicit = bytes[i + 4] === 0x43 && bytes[i + 5] === 0x53; // VR "CS"
    const len = explicit ? (bytes[i + 6] ?? 0) | ((bytes[i + 7] ?? 0) << 8) : (bytes[i + 4] ?? 0) | ((bytes[i + 5] ?? 0) << 8);
    const start = i + 8;
    if (len < 2 || len > 16 || start + len > bytes.length) continue;
    let value = "";
    for (let k = 0; k < len; k++) value += String.fromCharCode(bytes[start + k] ?? 0);
    return value.replace(/\0/g, "").trim().toUpperCase();
  }
  return "";
}

export function checkDicom(bytes: Uint8Array): CtCheck {
  const modality = dicomModality(bytes);
  if (modality === null) return { ok: false, reason: "This file is not a valid DICOM scan." };
  if (modality !== "CT") return { ok: false, reason: NOT_CT_MESSAGE };
  return { ok: true };
}

/**
 * Quick look at the pixels (RGBA): a CT slice is grayscale with a dark background.
 * Colour photos and bright documents are rejected here before the image is sent for the detailed check.
 */
export function checkPixels(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): CtCheck {
  const total = width * height;
  if (total === 0 || rgba.length < total * 4) return { ok: false, reason: "This image could not be read." };
  let coloured = 0;
  let dark = 0;
  for (let i = 0; i < total; i++) {
    const r = rgba[i * 4] ?? 0, g = rgba[i * 4 + 1] ?? 0, b = rgba[i * 4 + 2] ?? 0;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 40) coloured++;
    if ((r + g + b) / 3 < 40) dark++;
  }
  if (coloured / total > 0.2) return { ok: false, reason: NOT_CT_MESSAGE };
  if (dark / total < 0.1) return { ok: false, reason: NOT_CT_MESSAGE };
  return { ok: true };
}

/** Final decision from the detailed image check: only a confident head CT passes. */
export function checkVerdict(verdict: { isHeadCt: boolean; confidence: number } | null): CtCheck {
  if (!verdict) return { ok: false, reason: "We could not confirm this is a CT scan right now, so the analysis was not started. Please try again." };
  if (!verdict.isHeadCt || verdict.confidence < 0.6) return { ok: false, reason: NOT_CT_MESSAGE };
  return { ok: true };
}
