// Builds the A4 triage report with jsPDF (loaded on demand, browser only).
// Every text block is measured and wrapped before drawing, and the cursor moves past it, so nothing overlaps.
import { analyzeImages, clinicalImpression, CLASSES, estimateActivation, formatElapsed, needsManualReview, thrombolysisWindow, verificationStatus, type ImageAnalysis } from "./triage";

export type ReportRecord = {
  id: string; case_number: number; report_id?: string | null; patient_id: string; filename: string; predicted_class: string;
  confidence: number; uncertainty_std: number; triage_priority: string; probabilities: Record<string, number>;
  dicom_meta: Record<string, unknown>; original_b64: string; gradcam_b64: string; needs_manual_review: boolean;
  clinician_verified_label: string | null; clinician_notes: string | null; created_at: string;
  symptom_onset_at?: string | null; verified_at?: string | null;
};

const HU_TARGET: Record<string, string> = {
  "Hemorrhagic Stroke": "Acute blood 50–90 HU; Brain (40/80) & Subdural (80/200) windows",
  "Ischemic Stroke": "Hypoattenuation 20–30 HU; Narrow stroke window (32/8)",
  Normal: "Gray matter 35–45 HU, white matter 20–30 HU; Brain window (40/80)",
};

const asDataUrl = (b64: string) => (b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`);

async function compose(ct: string, cam: string | null, size = 768, opacity = 0.55): Promise<string> {
  const load = async (s: string) => { const im = new Image(); im.src = s; await im.decode(); return im; };
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(await load(ct), 0, 0, size, size);
  if (cam) { ctx.globalAlpha = opacity; ctx.globalCompositeOperation = "screen"; ctx.drawImage(await load(cam), 0, 0, size, size); }
  return c.toDataURL("image/png");
}

function sliceMmOf(meta: Record<string, unknown>): number {
  const n = parseFloat(String(meta["slice_thickness"] ?? "5"));
  return Number.isFinite(n) && n > 0 ? n : 5;
}

function analysisSentence(a: ImageAnalysis, cls: string): string {
  if (!a.hotspotFound) return "Grad-CAM shows no focal high-activation region; attention is diffuse, consistent with no focal lesion on the analysed slice.";
  const hu = `mean ${a.lesionHu} HU vs ${a.contralateralHu} HU contralateral (Δ ${a.deltaHu > 0 ? "+" : ""}${a.deltaHu} HU)`;
  const loc = `${a.side === "Midline" ? "midline" : `${a.side.toLowerCase()}-hemisphere`} ${a.region}`;
  if (cls === "Hemorrhagic Stroke") return `Focal hyperdense region in the ${loc}, ${a.axesMm[0]} × ${a.axesMm[1]} mm (${a.areaMm2} mm² on slice), ${hu}. Estimated volume by ABC/2 ≈ ${a.volumeMl} mL.`;
  if (cls === "Ischemic Stroke") return `Region of ${a.deltaHu < 0 ? "hypoattenuation" : "altered attenuation"} in the ${loc}, ${a.axesMm[0]} × ${a.axesMm[1]} mm (${a.areaMm2} mm² on slice), ${hu}. Estimated affected volume ≈ ${a.volumeMl} mL.`;
  return `Low-grade model attention in the ${loc} (peak activation ${a.peakActivation}); ${hu}. Not considered a focal lesion.`;
}

export async function downloadReportPdf(rec: ReportRecord, overlay?: { original: string; gradcam: string }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 15, CW = W - 2 * M, BOTTOM = H - 18, LH = 4.2;
  let y = 15;
  // Standard PDF fonts only cover WinAnsi; swap glyphs outside it so nothing renders as garbage.
  const clean = (t: string) => t.replace(/σ/g, "sigma").replace(/Δ/g, "diff").replace(/≈/g, "~").replace(/[^\x00-\xFF·×²—–’]/g, "");
  const rawText = doc.text.bind(doc);
  doc.text = ((txt: string | string[], ...rest: unknown[]) =>
    (rawText as (...a: unknown[]) => unknown)(Array.isArray(txt) ? txt.map(clean) : clean(txt), ...rest)) as typeof doc.text;
  const rawSplit = doc.splitTextToSize.bind(doc);
  doc.splitTextToSize = ((txt: string, w: number, o?: unknown) => rawSplit(clean(txt), w, o as never)) as typeof doc.splitTextToSize;

  const orig = overlay?.original ?? (rec.original_b64 ? asDataUrl(rec.original_b64) : "");
  const cam = overlay?.gradcam ?? (rec.gradcam_b64 ? asDataUrl(rec.gradcam_b64) : "");
  const sliceMm = sliceMmOf(rec.dicom_meta);
  const analysis = orig && cam ? await analyzeImages(orig, cam, sliceMm, rec.predicted_class) : null;
  const estimate = orig && cam ? await estimateActivation(orig, cam) : null;
  const ctImg = orig ? await compose(orig, null) : "";
  const camImg = orig && cam ? await compose(orig, cam) : "";

  const ensure = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 18; } };
  const setText = (size: number, bold = false, color: [number, number, number] = [25, 30, 40]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color);
  };
  const section = (t: string) => {
    ensure(22); // never leave a heading alone at the foot of a page
    y += 7;
    setText(10.5, true, [15, 60, 110]); doc.text(t.toUpperCase(), M, y);
    doc.setDrawColor(15, 60, 110); doc.setLineWidth(0.4); doc.line(M, y + 1.6, W - M, y + 1.6); y += 6.5;
  };
  /** Table with wrapped cells; row height = tallest cell. */
  const table = (cols: number[], rows: string[][], header?: string[]) => {
    const pad = 1.8;
    const draw = (cells: string[], head: boolean, shade: boolean) => {
      setText(8.5, head);
      const wrapped = cells.map((c, i) => doc.splitTextToSize(c, (cols[i] ?? 20) - 2 * pad) as string[]);
      const h = Math.max(...wrapped.map((l) => l.length)) * LH + 2 * pad - 0.6;
      ensure(h);
      if (head) { doc.setFillColor(228, 234, 242); doc.rect(M, y, CW, h, "F"); }
      else if (shade) { doc.setFillColor(247, 249, 251); doc.rect(M, y, CW, h, "F"); }
      let x = M;
      wrapped.forEach((l, i) => {
        setText(8.5, head || (i === 0 && !header));
        doc.text(l, x + pad, y + pad + 2.9);
        x += cols[i] ?? 20;
      });
      doc.setDrawColor(210, 216, 224); doc.setLineWidth(0.2); doc.line(M, y + h, W - M, y + h);
      y += h;
    };
    if (header) draw(header, true, false);
    rows.forEach((r, i) => draw(r, false, i % 2 === 1));
    y += 2;
  };
  const para = (text: string, size = 8.8, color: [number, number, number] = [25, 30, 40]) => {
    setText(size, false, color);
    const lines = doc.splitTextToSize(text, CW) as string[];
    for (const ln of lines) { ensure(LH + 0.4); doc.text(ln, M, y + 3); y += LH + 0.4; }
    y += 2;
  };

  // Title
  setText(14, true, [15, 30, 55]);
  doc.text("NEUROTRIAGE AI — HEAD CT STROKE ANALYSIS REPORT", W / 2, y, { align: "center" }); y += 5;
  setText(8, false, [100, 110, 125]);
  doc.text(`Generated ${new Date().toLocaleString()}  ·  Record ${rec.id}`, W / 2, y, { align: "center" }); y += 5;

  // Priority banner (two lines so long labels never collide)
  const col: [number, number, number] = rec.triage_priority.startsWith("STAT") ? [196, 32, 42] : rec.triage_priority === "URGENT" ? [214, 138, 8] : [18, 140, 96];
  doc.setFillColor(...col); doc.roundedRect(M, y, CW, 17, 1.5, 1.5, "F");
  setText(13, true, [255, 255, 255]); doc.text(`TRIAGE PRIORITY: ${rec.triage_priority}`, W / 2, y + 7, { align: "center" });
  setText(9.5, false, [255, 255, 255]);
  doc.text(`AI finding: ${rec.predicted_class}  ·  Confidence ${(rec.confidence * 100).toFixed(1)}%  ·  MC Dropout σ ${rec.uncertainty_std.toFixed(3)}`, W / 2, y + 13, { align: "center" });
  y += 21;
  if (needsManualReview(rec.confidence, rec.uncertainty_std)) {
    doc.setFillColor(255, 243, 214); doc.setDrawColor(214, 138, 8); doc.rect(M, y, CW, 8, "FD");
    setText(8.5, true, [120, 70, 0]);
    doc.text("HIGH MODEL UNCERTAINTY — σ > 0.12 or confidence < 70%. Mandatory manual radiologist review.", W / 2, y + 5.2, { align: "center" });
    y += 11;
  }

  // Metadata
  section("Patient & Study Metadata");
  const m = rec.dicom_meta;
  const onset = rec.symptom_onset_at ? new Date(rec.symptom_onset_at).getTime() : null;
  const onsetWindow = onset !== null ? thrombolysisWindow(onset, Date.now()) : null;
  const meta: [string, string][] = [
    ["Report ID", rec.report_id ?? `Case #${rec.case_number}`],
    ["Patient ID", rec.patient_id],
    ["Filename", rec.filename],
    ["Timestamp", new Date(rec.created_at).toLocaleString()],
    ["Modality", String(m["modality"] ?? "CT")],
    ["DICOM Study Date", String(m["study_date"] ?? "N/A")],
    ["Slice Thickness", String(m["slice_thickness"] ?? "N/A")],
    ["Inference Engine", m["engine"] === "simulator" ? "Built-in Clinical Simulator" : "Live FastAPI Backend (DenseNet-121)"],
    ["MC Dropout Uncertainty (σ)", `${rec.uncertainty_std.toFixed(3)} ${rec.needs_manual_review ? "(manual review required)" : "(within tolerance)"}`],
    ["Clinician Verification", rec.clinician_verified_label ? `${verificationStatus(rec.predicted_class, rec.clinician_verified_label)} — ${rec.clinician_verified_label}${rec.clinician_verified_label !== rec.predicted_class ? " (AI label overridden)" : " (AI label confirmed)"}${rec.verified_at ? `, ${new Date(rec.verified_at).toLocaleString()}` : ""}` : "Pending"],
    ["Symptom Onset Time", onset !== null ? new Date(onset).toLocaleString() : "Not recorded"],
    ["Thrombolytic Window (4.5 h)", onset !== null && onsetWindow ? `Onset to scan upload ${formatElapsed(Math.max(0, new Date(rec.created_at).getTime() - onset))}. At report time: ${onsetWindow.inside ? `INSIDE window, ${formatElapsed(onsetWindow.remainingMs)} remaining` : `OUTSIDE window, ${formatElapsed(onsetWindow.elapsedMs)} since onset`}.` : "Not assessed (no onset time recorded)"],
  ];
  const pairs: string[][] = [];
  for (let i = 0; i < meta.length; i += 2) {
    const a = meta[i], b = meta[i + 1];
    pairs.push([a?.[0] ?? "", a?.[1] ?? "", b?.[0] ?? "", b?.[1] ?? ""]);
  }
  setText(8.5);
  table([32, 58, 34, 56], pairs);

  // Probabilities
  section("Differential Classification Probabilities");
  table([46, 26, 108], CLASSES.map((c) => [c + (c === rec.predicted_class ? "  (AI)" : ""), `${((rec.probabilities[c] ?? 0) * 100).toFixed(1)}%`, HU_TARGET[c] ?? ""]), ["Class", "Probability", "Clinical HU Window Target"]);

  // Top slices
  const slices = (m["top_slices"] as { rank: number; slice_index: number; stroke_prob: number }[] | undefined) ?? [];
  if (slices.length) {
    section("Top-3 Abnormal Slices");
    table([30, 40, 110], slices.map((s) => [`Top #${s.rank}`, `Slice ${s.slice_index}`, `Stroke probability ${(s.stroke_prob * 100).toFixed(1)}%`]), ["Rank", "Slice", "Score"]);
  }

  // Images
  if (ctImg) {
    const gap = 8, iw = 76, x1 = M + (CW - 2 * iw - gap) / 2;
    ensure(iw + 30); // keep the heading with its images
    section("Visual Explainability (Top #1 Slice)");
    doc.addImage(ctImg, "PNG", x1, y, iw, iw, undefined, "NONE");
    if (camImg) doc.addImage(camImg, "PNG", x1 + iw + gap, y, iw, iw, undefined, "NONE");
    setText(7, true, [255, 255, 255]);
    for (const x0 of [x1, x1 + iw + gap]) { doc.text("R", x0 + 2, y + iw / 2); doc.text("L", x0 + iw - 4, y + iw / 2); }
    y += iw + 4;
    setText(8.5, true);
    doc.text("Brain-Windowed CT Scan (WL:40 WW:80)", x1 + iw / 2, y, { align: "center" });
    doc.text("Grad-CAM Spatial Lesion Heatmap (overlay)", x1 + iw * 1.5 + gap, y, { align: "center" });
    y += 4;
    // Heatmap colour scale
    const bx = x1 + iw + gap + 10, bw = iw - 26;
    for (let i = 0; i < 50; i++) {
      const t = i / 49;
      const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 3))), g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 2))), b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * t - 1)));
      doc.setFillColor(r * 255, g * 255, b * 255); doc.rect(bx + (bw / 50) * i, y, bw / 50 + 0.05, 2.5, "F");
    }
    setText(7, false, [90, 100, 115]);
    doc.text("low", bx - 1, y + 2.1, { align: "right" }); doc.text("high activation", bx + bw + 1, y + 2.1);
    doc.text("Image left = patient right (radiological convention)", x1 + iw / 2, y + 2.1, { align: "center" });
    y += 7;
  }

  // Quantitative analysis
  if (analysis) {
    section("Quantitative Image Analysis");
    table([62, 118], analysis.hotspotFound ? [
      ["Laterality", analysis.side === "Midline" ? "Midline" : `${analysis.side} hemisphere`],
      ...(estimate?.found ? [["Grad-CAM region estimate", `${estimate.hemisphere}, ~${estimate.roiPercent.toFixed(1)}% ROI activation area (bounding box vs head cross-section)`]] : []),
      ["Anatomical region", analysis.region],
      ["Lesion dimensions (in-plane)", `${analysis.axesMm[0]} × ${analysis.axesMm[1]} mm`],
      ["Lesion area on slice", `${analysis.areaMm2} mm²`],
      ["Estimated volume (ABC/2)", `${analysis.volumeMl} mL (slice thickness ${sliceMm} mm)`],
      ["Mean attenuation in lesion", `${analysis.lesionHu} HU`],
      ["Contralateral mirror region", `${analysis.contralateralHu} HU (Δ ${analysis.deltaHu > 0 ? "+" : ""}${analysis.deltaHu} HU)`],
      ["Peak Grad-CAM activation", analysis.peakActivation.toFixed(3)],
    ] : [["Focal activation", "None detected"], ["Peak Grad-CAM activation", analysis.peakActivation.toFixed(3)]]);
    para("Measurements are derived from the brain-windowed slice (HU estimated within 0–80 HU) and the Grad-CAM region above 50% of peak activation; they are approximate and must be confirmed on the source DICOM.", 7.5, [100, 110, 125]);
  }

  section("Automated Clinical Impression");
  para(clinicalImpression(rec.predicted_class, rec.confidence, rec.uncertainty_std));
  if (analysis) para(analysisSentence(analysis, rec.predicted_class));

  section("Clinician Notes");
  para(rec.clinician_notes?.trim() || "None recorded.");

  section("Medical Decision-Support Disclaimer");
  para("This report is generated by an AI clinical decision-support system and is intended to assist, not replace, qualified medical judgement. All findings must be confirmed by a board-certified radiologist before any diagnostic or therapeutic decision. Not cleared as a standalone diagnostic device.", 8, [90, 100, 115]);

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(210, 216, 224); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
    setText(7, false, [120, 128, 140]);
    doc.text(`NeuroTriage AI · ${rec.report_id ?? `Case #${rec.case_number}`} · ${rec.patient_id}`, M, H - 8);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: "right" });
  }
  doc.save(`NeuroTriage_${rec.report_id ?? `Case${rec.case_number}`}_${rec.patient_id}.pdf`);
}
