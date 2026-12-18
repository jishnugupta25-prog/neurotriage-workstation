// Pure triage rules + simulator image synthesis (browser canvas only inside render helpers).
export const CLASSES = ["Hemorrhagic Stroke", "Ischemic Stroke", "Normal"] as const;
export type StrokeClass = (typeof CLASSES)[number];
export type Priority = "STAT / CRITICAL" | "URGENT" | "ROUTINE";
export type SampleKind = "hemorrhage" | "ischemic" | "normal";
export type WindowKey = "brain" | "subdural" | "stroke" | "rgb";
/** A named preset, or a free window level / width chosen with the sliders. */
export type WindowSpec = WindowKey | { wl: number; ww: number };

export const WINDOWS: Record<Exclude<WindowKey, "rgb">, { wl: number; ww: number; label: string }> = {
  brain: { wl: 40, ww: 80, label: "Brain Window (WL:40 WW:80)" },
  subdural: { wl: 80, ww: 200, label: "Subdural Window (WL:80 WW:200)" },
  stroke: { wl: 32, ww: 8, label: "Narrow Stroke Window (WL:32 WW:8)" },
};

export const UNCERTAINTY_THRESHOLD = 0.12;
export const CONFIDENCE_THRESHOLD = 0.7;

export function priorityFor(cls: string): Priority {
  if (cls === "Hemorrhagic Stroke") return "STAT / CRITICAL";
  if (cls === "Ischemic Stroke") return "URGENT";
  return "ROUTINE";
}

export type VerificationStatus = "Pending" | "Confirmed" | "Amended";
/** Pending until a clinician verifies; Confirmed when they agree with the AI label, Amended when they override it. */
export function verificationStatus(predicted: string, verified: string | null | undefined): VerificationStatus {
  if (!verified) return "Pending";
  return verified === predicted ? "Confirmed" : "Amended";
}

/** Stroke priorities that start the elapsed triage timer. */
export function needsTriageTimer(priority: string): boolean {
  return priority === "STAT / CRITICAL" || priority === "URGENT";
}

export const THROMBOLYSIS_WINDOW_MS = 4.5 * 60 * 60 * 1000;
/** Time since symptom onset against the 4.5-hour thrombolytic window. */
export function thrombolysisWindow(onsetMs: number, nowMs: number): { elapsedMs: number; inside: boolean; remainingMs: number } {
  const elapsedMs = Math.max(0, nowMs - onsetMs);
  return { elapsedMs, inside: elapsedMs <= THROMBOLYSIS_WINDOW_MS, remainingMs: Math.max(0, THROMBOLYSIS_WINDOW_MS - elapsedMs) };
}

/** HH:MM:SS; hours keep counting past 99. */
export function formatElapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}

export function needsManualReview(confidence: number, std: number): boolean {
  return std > UNCERTAINTY_THRESHOLD || confidence < CONFIDENCE_THRESHOLD;
}

export function topClass(probs: Record<string, number>): { cls: StrokeClass; confidence: number } {
  let best: StrokeClass = "Normal";
  let conf = -1;
  for (const c of CLASSES) {
    const p = probs[c] ?? 0;
    if (p > conf) { best = c; conf = p; }
  }
  return { cls: best, confidence: Math.max(conf, 0) };
}

export function kindForClass(cls: string): SampleKind {
  return cls === "Hemorrhagic Stroke" ? "hemorrhage" : cls === "Ischemic Stroke" ? "ischemic" : "normal";
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Simulated calibrated prediction: probabilities, MC-dropout std, and 3 ranked slices. */
export function simulatePrediction(kind: SampleKind, seed: number) {
  const r = rng(seed);
  const main = kind === "hemorrhage" ? 0.82 + r() * 0.15 : kind === "ischemic" ? 0.58 + r() * 0.32 : 0.8 + r() * 0.17;
  const rest = 1 - main;
  const split = 0.3 + r() * 0.4;
  const target: StrokeClass = kind === "hemorrhage" ? "Hemorrhagic Stroke" : kind === "ischemic" ? "Ischemic Stroke" : "Normal";
  const others = CLASSES.filter((c) => c !== target);
  const probs: Record<string, number> = { [target]: round3(main) };
  probs[others[0] ?? "Normal"] = round3(rest * split);
  probs[others[1] ?? "Normal"] = round3(1 - main - rest * split);
  const std = round3(kind === "ischemic" ? 0.06 + r() * 0.12 : 0.02 + r() * 0.06);
  const base = 12 + Math.floor(r() * 6);
  const topSlices = [0, 1, 2].map((i) => ({
    rank: i + 1,
    slice_index: base + (i === 0 ? 0 : i === 1 ? 2 : -2),
    stroke_prob: round3(kind === "normal" ? (1 - main) * (1 - i * 0.2) : main * (1 - i * 0.12)),
  }));
  return { probs, std, topSlices };
}

function round3(n: number) { return Math.round(n * 1000) / 1000; }

const N = 256;

/** Synthetic HU field for an axial head CT slice. rank 1 shows the largest lesion. */
export function huField(kind: SampleKind, seed: number, rank: number): { hu: Float32Array; lesion: { x: number; y: number; r: number } } {
  const r = rng(seed + rank * 7919);
  const hu = new Float32Array(N * N);
  const cx = N / 2, cy = N / 2 + 4;
  const ax = 92 - rank * 3, ay = 110 - rank * 3;
  const lr = rng(seed);
  const lx = cx + (lr() > 0.5 ? 1 : -1) * (25 + lr() * 18);
  const ly = cy - 10 + lr() * 30;
  const lesR = (kind === "hemorrhage" ? 20 : 28) * (1 - (rank - 1) * 0.22);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x - cx) / ax, dy = (y - cy) / ay;
      const d = Math.sqrt(dx * dx + dy * dy);
      let v = -1000;
      if (d < 1.0 && d > 0.9) v = 900 + r() * 200; // skull
      else if (d <= 0.9 && d > 0.87) v = 60; // dura / cortex edge
      else if (d <= 0.87) {
        // gray/white: cortex ribbon gray, deeper white
        const gyri = Math.sin(Math.atan2(dy, dx) * 14 + d * 20) * 0.03;
        v = d > 0.68 + gyri ? 38 : 28;
        // ventricles
        const vx = (x - cx) / 16, vy = (y - cy + 6) / 30;
        const vl = ((Math.abs(x - cx) - 10) / 8) ** 2 + vy * vy;
        if (vl < 1 || vx * vx + ((y - cy - 22) / 6) ** 2 < 1) v = 6;
        // falx
        if (Math.abs(x - cx) < 1 && d < 0.85 && Math.abs(y - cy + 6) > 32) v = 70;
        const ld = Math.hypot(x - lx, y - ly);
        if (kind === "hemorrhage" && ld < lesR) v = 62 + 10 * (1 - ld / lesR);
        else if (kind === "hemorrhage" && ld < lesR + 6) v -= 6; // edema rim
        if (kind === "ischemic" && ld < lesR) v -= 9 * (1 - (ld / lesR) ** 2);
        v += (r() - 0.5) * 6;
      }
      hu[y * N + x] = v;
    }
  }
  return { hu, lesion: { x: lx, y: ly, r: lesR } };
}

export function windowValue(v: number, wl: number, ww: number): number {
  const lo = wl - ww / 2;
  return Math.max(0, Math.min(255, ((v - lo) / ww) * 255));
}

function newCanvas() {
  const c = document.createElement("canvas");
  c.width = N; c.height = N;
  return c;
}

export function renderWindowed(hu: Float32Array, win: WindowSpec): string {
  const c = newCanvas();
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(N, N);
  for (let i = 0; i < hu.length; i++) {
    const v = hu[i] ?? -1000;
    const o = i * 4;
    if (win === "rgb") {
      img.data[o] = windowValue(v, 40, 80);
      img.data[o + 1] = windowValue(v, 80, 200);
      img.data[o + 2] = windowValue(v, 32, 8);
    } else {
      const w = typeof win === "string" ? WINDOWS[win] : win;
      const g = windowValue(v, w.wl, w.ww);
      img.data[o] = g; img.data[o + 1] = g; img.data[o + 2] = g;
    }
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

function jet(t: number): [number, number, number] {
  const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 3)));
  const g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 2)));
  const b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 1)));
  return [r * 255, g * 255, b * 255];
}

export function renderGradcam(kind: SampleKind, lesion: { x: number; y: number; r: number }): string {
  const c = newCanvas();
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(N, N);
  const sigma = lesion.r * 0.8;
  const peak = kind === "normal" ? 0.25 : 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d2 = (x - lesion.x) ** 2 + (y - lesion.y) ** 2;
    const t = peak * Math.exp(-d2 / (2 * sigma * sigma));
    const [R, G, B] = jet(t);
    const o = (y * N + x) * 4;
    img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B;
    img.data[o + 3] = Math.round(Math.min(1, t * 1.4 + 0.05) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

/** Approximate windowing for stored 8-bit images: map gray 0..255 to HU -20..120, then re-window. */
export async function rewindowImage(src: string, win: WindowSpec): Promise<string> {
  if (win === "brain") return src;
  const im = new Image();
  im.src = src;
  await im.decode();
  const c = document.createElement("canvas");
  c.width = im.width; c.height = im.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(im, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const hu = new Float32Array(c.width * c.height);
  for (let i = 0; i < hu.length; i++) hu[i] = ((d.data[i * 4] ?? 0) / 255) * 80; // brain window inverse
  for (let i = 0; i < hu.length; i++) {
    const v = hu[i] ?? 0; const o = i * 4;
    if (win === "rgb") { d.data[o] = windowValue(v, 40, 80); d.data[o + 1] = windowValue(v, 80, 200); d.data[o + 2] = windowValue(v, 32, 8); }
    else { const w = typeof win === "string" ? WINDOWS[win] : win; const g = windowValue(v, w.wl, w.ww); d.data[o] = g; d.data[o + 1] = g; d.data[o + 2] = g; }
  }
  ctx.putImageData(d, 0, 0);
  return c.toDataURL("image/png");
}

export function clinicalImpression(cls: string, conf: number, std: number): string {
  const pct = (conf * 100).toFixed(1);
  const base =
    cls === "Hemorrhagic Stroke"
      ? `Findings suggestive of acute intracranial hemorrhage (model confidence ${pct}%). Hyperdense focus localized by Grad-CAM. Recommend immediate neuroradiology review and neurosurgical consultation; thrombolysis contraindicated pending confirmation.`
      : cls === "Ischemic Stroke"
        ? `Findings suggestive of early ischemic infarct (model confidence ${pct}%), with subtle hypoattenuation / loss of gray-white differentiation. Recommend urgent stroke-team review, CTA/CT perfusion, and thrombolysis eligibility assessment.`
        : `No acute intracranial hemorrhage or large territorial infarct detected (model confidence ${pct}%). Routine radiologist read recommended.`;
  return needsManualReview(conf, std) ? `${base} HIGH MODEL UNCERTAINTY (σ=${std.toFixed(3)}): manual review required.` : base;
}

export type ImageAnalysis = {
  hotspotFound: boolean;
  side: "Right" | "Left" | "Midline";
  region: string;
  areaMm2: number;
  axesMm: [number, number];
  volumeMl: number;
  lesionHu: number;
  contralateralHu: number;
  deltaHu: number;
  peakActivation: number;
};

/**
 * Pure analysis over brain-windowed CT gray values and a heat map (0..1), both size w×h.
 * The Grad-CAM region (≥50% of peak) bounds the search; inside it, the lesion is the set of pixels whose
 * locally-smoothed attenuation differs from the mirrored contralateral pixel by ≥ minDeltaHu in the
 * direction expected for the class (hyper for hemorrhage, hypo for ischemia). Falls back to the heat region.
 */
export function analyzeArrays(gray: Float32Array, heat: Float32Array, w: number, h: number, mmPerPx: number, sliceMm: number, slices = 3, polarity: "hyper" | "hypo" | "any" = "any", minDeltaHu = 3): ImageAnalysis {
  let peak = 0;
  for (let i = 0; i < heat.length; i++) peak = Math.max(peak, heat[i] ?? 0);
  const none: ImageAnalysis = { hotspotFound: false, side: "Midline", region: "No focal activation", areaMm2: 0, axesMm: [0, 0], volumeMl: 0, lesionHu: 0, contralateralHu: 0, deltaHu: 0, peakActivation: round3(peak) };
  if (peak < 0.5) return none; // diffuse, low-grade attention is not a focal finding
  const thr = 0.5 * peak;
  const huAt = (x: number, y: number) => {
    let t = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      t += ((gray[yy * w + xx] ?? 0) / 255) * 80; c++;
    }
    return t / Math.max(c, 1);
  };
  const region: number[] = [], lesion: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if ((heat[i] ?? 0) < thr) continue;
    region.push(i);
    const v = huAt(x, y), mv = huAt(w - 1 - x, y);
    if (v <= 0.5 || v >= 79.5) continue; // outside parenchyma (air / bone saturate the window)
    const d = v - mv;
    if ((polarity === "hyper" && d >= minDeltaHu) || (polarity === "hypo" && d <= -minDeltaHu) || (polarity === "any" && Math.abs(d) >= minDeltaHu)) lesion.push(i);
  }
  const pts = lesion.length >= 4 ? lesion : region;
  if (pts.length === 0) return none;
  let sx = 0, sy = 0, minX = w, maxX = 0, minY = h, maxY = 0, sumHu = 0, sumMirror = 0;
  for (const i of pts) {
    const x = i % w, y = Math.floor(i / w);
    sx += x; sy += y;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    sumHu += ((gray[i] ?? 0) / 255) * 80;
    sumMirror += ((gray[y * w + (w - 1 - x)] ?? 0) / 255) * 80;
  }
  const n = pts.length;
  const cx = sx / n, cy = sy / n;
  // Radiological convention: image left = patient right.
  const side = Math.abs(cx - w / 2) < w * 0.04 ? "Midline" : cx < w / 2 ? "Right" : "Left";
  const fy = cy / h;
  const depth = Math.hypot(cx - w / 2, cy - h / 2) / (w / 2);
  const zone = fy < 0.4 ? "frontal" : fy > 0.62 ? "occipital / posterior parietal" : "temporoparietal";
  const regionName = depth < 0.28 ? "deep gray matter / basal ganglia" : `${zone} lobe`;
  const a = (maxX - minX + 1) * mmPerPx, b = (maxY - minY + 1) * mmPerPx;
  const lesionHu = sumHu / n, contra = sumMirror / n;
  const volumeMl = (a * b * sliceMm * slices) / 2 / 1000; // ABC/2, mm³ → mL
  return {
    hotspotFound: true, side, region: regionName,
    areaMm2: Math.round(n * mmPerPx * mmPerPx), axesMm: [Math.round(a * 10) / 10, Math.round(b * 10) / 10],
    volumeMl: Math.round(volumeMl * 10) / 10, lesionHu: Math.round(lesionHu * 10) / 10,
    contralateralHu: Math.round(contra * 10) / 10, deltaHu: Math.round((lesionHu - contra) * 10) / 10,
    peakActivation: round3(peak),
  };
}

async function loadPixels(src: string, size: number): Promise<Uint8ClampedArray> {
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  const ctx = c.getContext("2d")!; ctx.drawImage(im, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

export type ActivationEstimate = {
  found: boolean;
  hemisphere: "Left Cerebral Hemisphere" | "Right Cerebral Hemisphere" | "Midline";
  /** Bounding box of the thresholded Grad-CAM region as a share of the head cross-section, in percent. */
  roiPercent: number;
  peakActivation: number;
};

/**
 * Affected side and size from the Grad-CAM map alone: threshold at 50% of peak, take the bounding box,
 * and compare its area with the head cross-section (non-background pixels of the brain-windowed slice).
 */
export function activationEstimate(gray: Float32Array, heat: Float32Array, w: number, h: number): ActivationEstimate {
  let peak = 0;
  for (let i = 0; i < heat.length; i++) peak = Math.max(peak, heat[i] ?? 0);
  const none: ActivationEstimate = { found: false, hemisphere: "Midline", roiPercent: 0, peakActivation: round3(peak) };
  if (peak < 0.5) return none;
  const thr = 0.5 * peak;
  let minX = w, maxX = -1, minY = h, maxY = -1, head = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if ((gray[i] ?? 0) > 0) head++;
    if ((heat[i] ?? 0) < thr) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (maxX < 0) return none;
  const box = (maxX - minX + 1) * (maxY - minY + 1);
  const cx = (minX + maxX + 1) / 2;
  // Radiological convention: image left = patient right.
  const hemisphere = Math.abs(cx - w / 2) < w * 0.04 ? "Midline" : cx < w / 2 ? "Right Cerebral Hemisphere" : "Left Cerebral Hemisphere";
  return { found: true, hemisphere, roiPercent: Math.min(100, Math.round((box / (head || w * h)) * 1000) / 10), peakActivation: round3(peak) };
}

async function loadGrayHeat(ctSrc: string, camSrc: string, S: number): Promise<{ gray: Float32Array; heat: Float32Array }> {
  const [ct, cam] = await Promise.all([loadPixels(ctSrc, S), loadPixels(camSrc, S)]);
  const gray = new Float32Array(S * S), heat = new Float32Array(S * S);
  let hasAlpha = false;
  for (let i = 0; i < S * S; i++) if ((cam[i * 4 + 3] ?? 255) < 250) { hasAlpha = true; break; }
  for (let i = 0; i < S * S; i++) {
    gray[i] = ct[i * 4] ?? 0;
    const r = cam[i * 4] ?? 0, b = cam[i * 4 + 2] ?? 0, al = cam[i * 4 + 3] ?? 0;
    heat[i] = hasAlpha ? al / 255 : Math.max(0, (r - b) / 255);
  }
  return { gray, heat };
}

/** Browser: hemisphere and ROI share for a brain-windowed CT image with its Grad-CAM overlay. */
export async function estimateActivation(ctSrc: string, camSrc: string): Promise<ActivationEstimate> {
  const S = 256;
  const { gray, heat } = await loadGrayHeat(ctSrc, camSrc, S);
  return activationEstimate(gray, heat, S, S);
}

/** Browser: analyze a brain-windowed CT image with its Grad-CAM overlay. */
export async function analyzeImages(ctSrc: string, camSrc: string, sliceMm: number, cls: string, fovMm = 230): Promise<ImageAnalysis> {
  const S = 256;
  const { gray, heat } = await loadGrayHeat(ctSrc, camSrc, S);
  const pol = cls === "Hemorrhagic Stroke" ? "hyper" : cls === "Ischemic Stroke" ? "hypo" : "any";
  return analyzeArrays(gray, heat, S, S, fovMm / S, sliceMm, 3, pol);
}

/** Maps a pointer position inside the viewer frame to image pixel coordinates (image drawn with object-contain). */
export function frameToPixel(fx: number, fy: number, frameW: number, frameH: number, imgW: number, imgH: number): { x: number; y: number } | null {
  if (frameW <= 0 || frameH <= 0 || imgW <= 0 || imgH <= 0) return null;
  const scale = Math.min(frameW / imgW, frameH / imgH);
  const x = Math.floor((fx - (frameW - imgW * scale) / 2) / scale);
  const y = Math.floor((fy - (frameH - imgH * scale) / 2) / scale);
  if (x < 0 || y < 0 || x >= imgW || y >= imgH) return null;
  return { x, y };
}

/** HU shown by an 8-bit gray level under a window (inverse of windowValue; approximate at the clipped ends). */
export function huFromGray(gray: number, wl: number, ww: number): number {
  return Math.round(wl - ww / 2 + (Math.max(0, Math.min(255, gray)) / 255) * ww);
}

/** Viewer keyboard shortcuts: 1/2/3 pick an HU window preset, G toggles the Grad-CAM overlay. */
export type ViewerShortcut = { type: "preset"; preset: Exclude<WindowKey, "rgb"> } | { type: "toggle-gradcam" };
export function viewerShortcut(key: string): ViewerShortcut | null {
  if (key === "1") return { type: "preset", preset: "brain" };
  if (key === "2") return { type: "preset", preset: "subdural" };
  if (key === "3") return { type: "preset", preset: "stroke" };
  if (key === "g" || key === "G") return { type: "toggle-gradcam" };
  return null;
}

export const PIPELINE_STEPS = ["Parsing DICOM / HU Rescaling", "3-Channel Windowing", "DenseNet-121 + MC Dropout", "Grad-CAM Generation"] as const;
export const PIPELINE_STEP_MS = 700;
/** Which pipeline step is shown after `elapsedMs`; the last step stays until the result arrives. */
export function pipelineStage(elapsedMs: number, stepMs = PIPELINE_STEP_MS): number {
  return Math.max(0, Math.min(PIPELINE_STEPS.length - 1, Math.floor(elapsedMs / stepMs)));
}
