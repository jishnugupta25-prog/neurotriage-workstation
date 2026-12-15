import type React from "react";
import { useNavigate } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Activity, AlertTriangle, Brain, Download, FileUp, Loader2, LogOut, MessageSquareText, Search, Settings2, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CLASSES, WINDOWS, hashString, huField, needsManualReview, priorityFor, renderGradcam,
  renderWindowed, rewindowImage, simulatePrediction, topClass, type SampleKind, type WindowKey,
} from "@/lib/triage";
import { downloadReportPdf, type ReportRecord } from "@/lib/report-pdf";
import { BrandLogo } from "@/components/BrandLogo";
import { MessageCenter } from "@/components/MessageCenter";
import { canAcquireScans, patientCode } from "@/lib/portal-access";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const LIST_COLS = "id,case_number,report_id,patient_id,user_id,filename,predicted_class,confidence,uncertainty_std,triage_priority,needs_manual_review,clinician_verified_label,created_at";
type CaseRecord = ReportRecord & { user_id: string | null };
type PatientSummary = { patient_id: string | null; user_id: string | null; report_count: number | null; last_report_at: string | null; critical_count: number | null };
type ListRow = Pick<ReportRecord, "id" | "case_number" | "patient_id" | "filename" | "predicted_class" | "confidence" | "uncertainty_std" | "triage_priority" | "needs_manual_review" | "clinician_verified_label" | "created_at"> & { user_id: string | null; report_id: string | null };

export const logsQuery = queryOptions({
  queryKey: ["prediction_logs"],
  queryFn: async (): Promise<ListRow[]> => {
    const { data, error } = await supabase.from("prediction_logs").select(LIST_COLS).order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return data as ListRow[];
  },
  refetchInterval: 5000,
});

async function fetchRecord(id: string): Promise<CaseRecord> {
  const { data, error } = await supabase.from("prediction_logs").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as unknown as CaseRecord;
}



type Mode = "live" | "sim";
type TopSlice = { rank: number; slice_index: number; stroke_prob: number; original_b64?: string; gradcam_b64?: string };

const PRIORITY_STYLE: Record<string, string> = {
  "STAT / CRITICAL": "bg-critical text-critical-foreground",
  URGENT: "bg-urgent text-urgent-foreground",
  ROUTINE: "bg-routine text-routine-foreground",
};

const SAMPLES: { kind: SampleKind; label: string }[] = [
  { kind: "hemorrhage", label: "Acute Hemorrhage" },
  { kind: "ischemic", label: "Early Ischemic Infarct" },
  { kind: "normal", label: "Normal" },
];

const dataUrl = (b64: string) => (b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`);

export function Workstation({ portal }: { portal: "patient" | "staff" }) {
  const [detailOpen, setDetailOpen] = useState(false);
  const isStaff = portal === "staff";
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [myPatientId, setMyPatientId] = useState("");
  const [tab, setTab] = useState("acquisition");
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => { setEmail(data.user?.email ?? ""); setMyPatientId(data.user ? patientCode(data.user.id) : ""); }); }, []);
  const summaryQuery = useQuery({
    queryKey: ["patient_report_summary"],
    enabled: isStaff,
    refetchInterval: 5000,
    queryFn: async (): Promise<PatientSummary[]> => {
      const { data, error } = await supabase.from("patient_report_summary").select("*").order("last_report_at", { ascending: false }).limit(500);
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const patients = summaryQuery.data ?? [];
  const totalReports = patients.reduce((n, x) => n + (x.report_count ?? 0), 0);
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }
  const { data: logs } = useSuspenseQuery(logsQuery);
  const [mode, setMode] = useState<Mode>("sim");
  const [apiUrl, setApiUrl] = useState("http://localhost:8000/api/v1");
  const [file, setFile] = useState<File | null>(null);
  const [sample, setSample] = useState<SampleKind | null>(null);
  const [active, setActive] = useState<CaseRecord | null>(null);
  const [rank, setRank] = useState(1);
  const [win, setWin] = useState<WindowKey>("brain");
  const [opacity, setOpacity] = useState(55);
  const [search, setSearch] = useState("");
  const [prioFilter, setPrioFilter] = useState("all");
  const [view, setView] = useState<{ ct: string; cam: string } | null>(null);
  const [verLabel, setVerLabel] = useState("");
  const [notes, setNotes] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const m = localStorage.getItem("nt_mode"); const u = localStorage.getItem("nt_api");
    if (m === "live" || m === "sim") setMode(m);
    if (u) setApiUrl(u);
  }, []);
  useEffect(() => { localStorage.setItem("nt_mode", mode); localStorage.setItem("nt_api", apiUrl); }, [mode, apiUrl]);

  useEffect(() => {
    setVerLabel(active?.clinician_verified_label ?? active?.predicted_class ?? "");
    setNotes(active?.clinician_notes ?? "");
    setRank(1);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Render the viewer images for the active case, slice rank and HU window.
  useEffect(() => {
    if (!active) { setView(null); return; }
    let cancelled = false;
    const meta = active.dicom_meta;
    const kindMeta = meta["seed"];
    (async () => {
      let out: { ct: string; cam: string };
      if (typeof kindMeta === "string") {
        const kind = kindMeta as SampleKind;
        const seedNum = typeof meta["seed_num"] === "number" ? meta["seed_num"] : hashString(active.patient_id);
        const { hu, lesion } = huField(kind, seedNum, rank);
        out = { ct: renderWindowed(hu, win), cam: renderGradcam(kind, lesion) };
      } else {
        const slices = (meta["top_slices"] as TopSlice[] | undefined) ?? [];
        const s = slices.find((x) => x.rank === rank);
        const ct0 = dataUrl(s?.original_b64 || active.original_b64);
        out = { ct: await rewindowImage(ct0, win), cam: dataUrl(s?.gradcam_b64 || active.gradcam_b64) };
      }
      if (!cancelled) setView(out);
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [active, rank, win]);

  const runTriage = useMutation({
    mutationFn: async () => {
      if (!canAcquireScans(portal)) throw new Error("Staff accounts cannot upload scans or run CT triage");
      if (!file && !sample) throw new Error("Upload a scan or pick a sample CT");
      let row: Omit<ReportRecord, "id" | "case_number" | "created_at" | "patient_id" | "report_id">;
      if (mode === "live") {
        if (!file) throw new Error("Live mode needs an uploaded file");
        const fd = new FormData(); fd.append("file", file); fd.append("patient_id", myPatientId);
        let res: Response;
        try { res = await fetch(`${apiUrl.replace(/\/$/, "")}/predict`, { method: "POST", body: fd }); }
        catch { throw new Error(`Could not reach the inference server at ${apiUrl}`); }
        if (!res.ok) throw new Error(`Inference server returned ${res.status}`);
        const j = (await res.json()) as Record<string, unknown>;
        const probs = (j["probabilities"] as Record<string, number>) ?? {};
        const tc = topClass(probs);
        const cls = (j["predicted_class"] as string) ?? tc.cls;
        const conf = (j["confidence"] as number) ?? tc.confidence;
        const std = (j["uncertainty_std"] as number) ?? 0;
        row = {
          filename: file.name, predicted_class: cls, confidence: conf, uncertainty_std: std,
          triage_priority: (j["triage_priority"] as string) ?? priorityFor(cls), probabilities: probs,
          dicom_meta: { ...((j["dicom_meta"] as object) ?? {}), top_slices: j["top_slices"] ?? [], backend_id: j["id"] ?? null },
          original_b64: (j["original_b64"] as string) ?? "", gradcam_b64: (j["gradcam_b64"] as string) ?? "",
          needs_manual_review: needsManualReview(conf, std), clinician_verified_label: null, clinician_notes: null,
        };
      } else {
        const name = file?.name ?? `sample_${sample}_axial.dcm`;
        const seedNum = hashString(name + myPatientId + Date.now());
        const kind: SampleKind = sample ?? (["hemorrhage", "ischemic", "normal"] as const)[hashString(name) % 3] ?? "normal";
        const sim = simulatePrediction(kind, seedNum);
        const tc = topClass(sim.probs);
        const { hu, lesion } = huField(kind, seedNum, 1);
        row = {
          filename: name, predicted_class: tc.cls, confidence: tc.confidence, uncertainty_std: sim.std,
          triage_priority: priorityFor(tc.cls), probabilities: sim.probs,
          dicom_meta: { study_date: new Date().toISOString().slice(0, 10), slice_thickness: "5.0 mm", modality: "CT", seed: kind, seed_num: seedNum, top_slices: sim.topSlices, engine: "simulator" },
          original_b64: renderWindowed(hu, "brain"), gradcam_b64: renderGradcam(kind, lesion),
          needs_manual_review: needsManualReview(tc.confidence, sim.std), clinician_verified_label: null, clinician_notes: null,
        };
      }
      const { data, error } = await supabase.from("prediction_logs").insert(row as never).select("*").single();
      if (error) throw new Error(error.message);
      return data as unknown as CaseRecord;
    },
    onSuccess: (rec) => { setActive(rec); setTab("priority"); qc.invalidateQueries({ queryKey: logsQuery.queryKey }); toast.success(`Report ${rec.report_id ?? `#${rec.case_number}`}: ${rec.triage_priority}`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const verify = useMutation({
    mutationFn: async () => {
      if (!active) throw new Error("No active case");
      const { data, error } = await supabase.from("prediction_logs").update({ clinician_verified_label: verLabel, clinician_notes: notes || null }).eq("id", active.id).select("*").single();
      if (error) throw new Error(error.message);
      return data as unknown as CaseRecord;
    },
    onSuccess: (rec) => { setActive(rec); qc.invalidateQueries({ queryKey: logsQuery.queryKey }); toast.success("Clinician verification saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function downloadPdf(id: string) {
    try {
      const rec = active?.id === id ? active : await fetchRecord(id);
      const backendId = rec.dicom_meta["backend_id"];
      if (mode === "live" && backendId) {
        try {
          const r = await fetch(`${apiUrl.replace(/\/$/, "")}/report/${String(backendId)}`);
          if (r.ok && (r.headers.get("content-type") ?? "").includes("pdf")) {
            const url = URL.createObjectURL(await r.blob());
            const a = document.createElement("a"); a.href = url; a.download = `NeuroTriage_Case${rec.case_number}.pdf`; a.click();
            URL.revokeObjectURL(url); return;
          }
        } catch { /* fall back to local PDF */ }
      }
      let overlay: { original: string; gradcam: string } | undefined;
      const k = rec.dicom_meta["seed"];
      if (typeof k === "string") {
        const seedNum = typeof rec.dicom_meta["seed_num"] === "number" ? rec.dicom_meta["seed_num"] : hashString(rec.patient_id);
        const { hu, lesion } = huField(k as SampleKind, seedNum, 1);
        overlay = { original: renderWindowed(hu, "brain"), gradcam: renderGradcam(k as SampleKind, lesion) };
      }
      await downloadReportPdf(rec, overlay);
    } catch (e) { toast.error(e instanceof Error ? e.message : "PDF failed"); }
  }

  async function inspect(id: string) {
    try { setActive(await fetchRecord(id)); setDetailOpen(true); if (!isStaff) setTab("priority"); } catch (e) { toast.error(e instanceof Error ? e.message : "Load failed"); }
  }

  const filtered = useMemo(
    () => logs.filter((r) => `${r.patient_id} ${r.report_id ?? ""}`.toLowerCase().includes(search.toLowerCase()) && (prioFilter === "all" || r.triage_priority === prioFilter)),
    [logs, search, prioFilter],
  );
  const slices = ((active?.dicom_meta["top_slices"] as TopSlice[] | undefined) ?? []);
  const lowConfidence = active ? needsManualReview(active.confidence, active.uncertainty_std) : false;

  const priorityPanel = (
          <Panel title="Triage Priority" icon={<AlertTriangle className="size-4" />}>
            {active ? (
              <div className="space-y-3">
                <div className={`rounded-md px-4 py-3 ${PRIORITY_STYLE[active.triage_priority] ?? ""}`}>
                  <p className="font-mono text-xs opacity-80">{active.report_id ?? `CASE #${active.case_number}`} · {active.patient_id}</p>
                  <p className="text-xl font-bold tracking-wide">{active.triage_priority}</p>
                  <p className="text-sm">{active.predicted_class} · {(active.confidence * 100).toFixed(1)}%</p>
                </div>
                {lowConfidence && (
                  <div className="flex gap-2 rounded-md border border-urgent/50 bg-urgent/10 p-3 text-sm">
                    <AlertTriangle className="size-4 shrink-0 text-urgent" />
                    <span>High model uncertainty (MC Dropout σ = {active.uncertainty_std.toFixed(3)}, confidence {(active.confidence * 100).toFixed(1)}%). Manual review required.</span>
                  </div>
                )}
                <div className="space-y-2">
                  {CLASSES.map((c) => {
                    const p = active.probabilities[c] ?? 0;
                    return (
                      <div key={c}>
                        <div className="flex justify-between text-xs"><span>{c}</span><span className="font-mono">{(p * 100).toFixed(1)}%</span></div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                          <div className={`h-full ${c === "Hemorrhagic Stroke" ? "bg-critical" : c === "Ischemic Stroke" ? "bg-urgent" : "bg-routine"}`} style={{ width: `${p * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="font-mono text-[11px] text-muted-foreground">MC Dropout σ = {active.uncertainty_std.toFixed(3)}</p>
                </div>
              </div>
            ) : <p className="text-sm text-muted-foreground">Run an AI triage in Acquisition, or pick a report from My Reports.</p>}
          </Panel>
  );
  const verifyPanel = (
          <Panel title="Clinician Verification" icon={<ShieldCheck className="size-4" />}>
            {active ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Confirm / override AI label</Label>
                  <Select value={verLabel} onValueChange={setVerLabel}>
                    <SelectTrigger aria-label="Verified label"><SelectValue placeholder="Select label" /></SelectTrigger>
                    <SelectContent>{CLASSES.map((c) => <SelectItem key={c} value={c}>{c}{c === active.predicted_class ? " (AI)" : ""}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="notes">Clinical notes</Label>
                  <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Findings, follow-up, consults…" />
                </div>
                <Button variant="secondary" className="w-full" onClick={() => verify.mutate()} disabled={verify.isPending || !verLabel}>Save Verification</Button>
                {active.clinician_verified_label && <p className="text-xs text-routine">Verified as {active.clinician_verified_label}</p>}
              </div>
            ) : <p className="text-sm text-muted-foreground">No active case.</p>}
          </Panel>
  );
  const explainPanel = (
          <Panel title="Visual Explainability" icon={<Brain className="size-4" />}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex rounded-md border border-border p-0.5">
                {[1, 2, 3].map((r) => {
                  const s = slices.find((x) => x.rank === r);
                  return (
                    <Button key={r} size="sm" variant={rank === r ? "default" : "ghost"} onClick={() => setRank(r)} disabled={!active}>
                      Top #{r}{s && <span className="ml-1 font-mono text-[10px] opacity-70">s{s.slice_index} · {(s.stroke_prob * 100).toFixed(0)}%</span>}
                    </Button>
                  );
                })}
              </div>
              <Select value={win} onValueChange={(v) => setWin(v as WindowKey)}>
                <SelectTrigger className="w-[270px]" aria-label="HU window"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(WINDOWS) as (keyof typeof WINDOWS)[]).map((k) => <SelectItem key={k} value={k}>{WINDOWS[k].label}</SelectItem>)}
                  <SelectItem value="rgb">3-Channel Composite RGB</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Viewer label={`Axial CT · ${win === "rgb" ? "3-Channel Composite RGB" : WINDOWS[win].label}`}>
                {view && <img src={view.ct} alt="Windowed axial CT slice" className="size-full object-contain" />}
              </Viewer>
              <Viewer label="Grad-CAM Spatial Lesion Heatmap">
                {view && <>
                  <img src={view.ct} alt="" className="absolute inset-0 size-full object-contain" />
                  <img src={view.cam} alt="Grad-CAM heatmap" className="absolute inset-0 size-full object-contain mix-blend-screen" style={{ opacity: opacity / 100 }} />
                </>}
              </Viewer>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Label className="shrink-0 text-xs">Heatmap opacity</Label>
              <Slider value={[opacity]} onValueChange={(v) => setOpacity(v[0] ?? 0)} min={0} max={100} step={1} aria-label="Heatmap opacity" />
              <span className="w-10 text-right font-mono text-xs">{opacity}%</span>
            </div>
          </Panel>
  );
  const auditPanel = (
          <Panel title={isStaff ? "Diagnostic Audit Log · All Patients" : "My Reports"} icon={<Activity className="size-4" />}>
            {isStaff && <div className="mb-3 flex flex-wrap gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <Input placeholder="Search patient ID or report ID" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
              </div>
              <Select value={prioFilter} onValueChange={setPrioFilter}>
                <SelectTrigger className="w-[190px]" aria-label="Priority filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All priorities</SelectItem>
                  <SelectItem value="STAT / CRITICAL">STAT / CRITICAL</SelectItem>
                  <SelectItem value="URGENT">URGENT</SelectItem>
                  <SelectItem value="ROUTINE">ROUTINE</SelectItem>
                </SelectContent>
              </Select>
            </div>}
            <div className="overflow-x-auto rounded-md border border-border">
              <Table className="min-w-[860px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
                <TableHeader><TableRow>
                  <TableHead>Report ID</TableHead><TableHead>Patient ID</TableHead><TableHead>Prediction</TableHead><TableHead>Priority</TableHead>
                  <TableHead>σ</TableHead><TableHead>Verified</TableHead><TableHead>Time</TableHead><TableHead className="text-right">PDF</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id} onClick={() => inspect(r.id)} className={`cursor-pointer ${active?.id === r.id ? "bg-primary/10" : ""}`}>
                      <TableCell className="font-mono text-xs">{r.report_id ?? `#${r.case_number}`}</TableCell>
                      <TableCell className="font-mono text-xs">{r.patient_id}</TableCell>
                      <TableCell>{r.predicted_class} <span className="font-mono text-xs text-muted-foreground">{(r.confidence * 100).toFixed(0)}%</span></TableCell>
                      <TableCell><span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${PRIORITY_STYLE[r.triage_priority] ?? ""}`}>{r.triage_priority}</span></TableCell>
                      <TableCell className={`font-mono text-xs ${r.needs_manual_review ? "text-urgent" : ""}`}>{r.uncertainty_std.toFixed(3)}</TableCell>
                      <TableCell className="text-xs">{r.clinician_verified_label ?? <span className="text-muted-foreground">Pending</span>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</TableCell>
                      <TableCell className="text-right">
                        <Button size="icon" variant="ghost" aria-label={`Download PDF for report ${r.report_id ?? r.case_number}`} onClick={(e) => { e.stopPropagation(); void downloadPdf(r.id); }}><Download className="size-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filtered.length === 0 && <TableRow><TableCell colSpan={8} className="py-6 text-center text-muted-foreground">{isStaff ? "No cases match." : "No reports yet. Run an AI triage to create your first report."}</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </Panel>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/60 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <BrandLogo className="size-11" />
            <div>
              <h1 className="text-lg font-semibold tracking-tight">NeuroTriage AI</h1>
              <p className="text-xs text-muted-foreground">{isStaff ? "Staff Portal · All patient cases" : "Patient Portal · My scans & reports"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["3-Channel HU Windowing", "DenseNet-121", "Grad-CAM XAI", "MC Dropout"].map((b) => (
              <Badge key={b} variant="outline" className="border-primary/30 font-mono text-[10px] text-primary">{b}</Badge>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {canAcquireScans(portal) && <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm"><Settings2 className="size-4" />{mode === "live" ? "Live FastAPI Backend" : "Built-in Clinical Simulator"}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Inference Engine</DialogTitle>
                  <DialogDescription>Choose where predictions come from. Every result is saved to the audit log.</DialogDescription>
                </DialogHeader>
                <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)} className="gap-3">
                  <Label className="flex items-start gap-3 rounded-md border border-border p-3"><RadioGroupItem value="live" className="mt-0.5" />
                    <span><span className="block font-medium">Live FastAPI Backend</span><span className="text-xs text-muted-foreground">POST /predict to your PyTorch DenseNet-121 server.</span></span></Label>
                  <Label className="flex items-start gap-3 rounded-md border border-border p-3"><RadioGroupItem value="sim" className="mt-0.5" />
                    <span><span className="block font-medium">Built-in Clinical Simulator</span><span className="text-xs text-muted-foreground">Synthetic axial CT slices and Grad-CAM overlays, generated in the browser.</span></span></Label>
                </RadioGroup>
                <div className="space-y-1.5">
                  <Label htmlFor="api">API base URL</Label>
                  <Input id="api" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} disabled={mode !== "live"} className="font-mono text-xs" />
                </div>
                <DialogFooter><p className="text-xs text-muted-foreground">Saved in this browser.</p></DialogFooter>
              </DialogContent>
            </Dialog>}
            {!isStaff && <Button size="sm" disabled={!active} onClick={() => active && downloadPdf(active.id)}><Download className="size-4" />Download Triage PDF</Button>}
            <span className="hidden max-w-[180px] truncate text-xs text-muted-foreground md:inline" title={email}>{email}</span>
            <Button size="sm" variant="ghost" onClick={signOut}><LogOut className="size-4" />Sign out</Button>
          </div>
        </div>
      </header>

      {isStaff ? (
      <main className="mx-auto max-w-[1600px] space-y-4 p-4">
        <Panel title="Patients Overview" icon={<Users className="size-4" />}>
          <div className="mb-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Patients with reports</p><p className="font-mono text-2xl font-semibold" data-testid="patient-count">{patients.length}</p></div>
            <div className="rounded-md border border-border bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Total reports</p><p className="font-mono text-2xl font-semibold" data-testid="report-count">{totalReports}</p></div>
          </div>
          <div className="max-h-64 overflow-auto rounded-md border border-border">
            <Table className="min-w-[560px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
              <TableHeader><TableRow><TableHead>Patient ID</TableHead><TableHead>Reports</TableHead><TableHead>Critical</TableHead><TableHead>Latest report</TableHead><TableHead className="text-right">Filter</TableHead></TableRow></TableHeader>
              <TableBody>
                {patients.map((x) => (
                  <TableRow key={`${x.patient_id}-${x.user_id}`}>
                    <TableCell className="font-mono text-xs">{x.patient_id}</TableCell>
                    <TableCell className="font-mono">{x.report_count ?? 0}</TableCell>
                    <TableCell className={`font-mono ${x.critical_count ? "text-critical" : ""}`}>{x.critical_count ?? 0}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{x.last_report_at ? new Date(x.last_report_at).toLocaleString() : "-"}</TableCell>
                    <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => setSearch(x.patient_id ?? "")}>Show reports</Button></TableCell>
                  </TableRow>
                ))}
                {patients.length === 0 && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">{summaryQuery.isPending ? "Loading patients…" : "No patients yet."}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Panel>
        {auditPanel}
        <p className="text-center text-[11px] text-muted-foreground">Click any report to open the patient's full analysis and private messages.</p>
        <Dialog open={detailOpen && !!active} onOpenChange={setDetailOpen}>
          <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{active ? `${active.report_id ?? `Case #${active.case_number}`} · ${active.patient_id}` : "Patient report"}</DialogTitle>
              <DialogDescription>Stroke report, visual explainability and private messages for this patient only.</DialogDescription>
            </DialogHeader>
            {active && <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="space-y-4">
                {priorityPanel}
                {verifyPanel}
                <Button className="w-full" onClick={() => downloadPdf(active.id)}><Download className="size-4" />Download Triage PDF</Button>
              </div>
              <div className="min-w-0 space-y-4">
                {explainPanel}
                <MessageCenter key={active.id} portal="staff" activeCase={active} cases={logs} />
              </div>
            </div>}
          </DialogContent>
        </Dialog>
      </main>
      ) : (
      <main className="mx-auto max-w-[1200px] p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <div className="overflow-x-auto pb-1">
            <TabsList className="h-auto w-max min-w-full justify-start gap-1 p-1">
              <TabsTrigger value="acquisition" className="gap-1.5"><FileUp className="size-4" />Acquisition</TabsTrigger>
              <TabsTrigger value="priority" className="gap-1.5"><AlertTriangle className="size-4" />Triage Priority</TabsTrigger>
              <TabsTrigger value="explain" className="gap-1.5"><Brain className="size-4" />Visual Explainability</TabsTrigger>
              <TabsTrigger value="messages" className="gap-1.5"><MessageSquareText className="size-4" />Messages</TabsTrigger>
              <TabsTrigger value="reports" className="gap-1.5"><Activity className="size-4" />My Reports</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="acquisition" className="mx-auto max-w-xl">
          {canAcquireScans(portal) && <Panel title="Acquisition" icon={<FileUp className="size-4" />}>
            <div className="space-y-3">
              <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Your patient ID <span className="ml-1 font-mono text-sm text-foreground">{myPatientId || "…"}</span>
                <span className="block">Assigned automatically. Each report you run gets its own report ID.</span>
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setSample(null); } }}
                className="w-full rounded-md border border-dashed border-border bg-muted/40 p-5 text-center text-sm transition-colors hover:border-primary/60"
              >
                <FileUp className="mx-auto mb-1 size-5 text-muted-foreground" />
                {file ? <span className="font-mono text-xs">{file.name}</span> : <span className="text-muted-foreground">Drop or browse .dcm, .png, .jpg, .zip</span>}
              </button>
              <input ref={fileRef} type="file" accept=".dcm,.png,.jpg,.jpeg,.zip" className="hidden" aria-label="Upload CT scan"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setSample(null); } }} />
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">Sample CT presets{mode === "live" && " (simulator only)"}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {SAMPLES.map((s) => (
                    <Button key={s.kind} variant={sample === s.kind ? "default" : "secondary"} size="sm" className="h-auto whitespace-normal py-1.5 text-xs"
                      aria-pressed={sample === s.kind} disabled={mode === "live"} onClick={() => { setSample(s.kind); setFile(null); }}>{s.label}</Button>
                  ))}
                </div>
              </div>
              <Button className="w-full" onClick={() => runTriage.mutate()} disabled={runTriage.isPending}>
                {runTriage.isPending ? <Loader2 className="size-4 animate-spin" /> : <Activity className="size-4" />}Run AI Triage
              </Button>
            </div>
          </Panel>}
          </TabsContent>
          <TabsContent value="priority" className="mx-auto max-w-xl">{priorityPanel}</TabsContent>
          <TabsContent value="explain">{explainPanel}</TabsContent>
          <TabsContent value="messages" className="mx-auto max-w-3xl"><MessageCenter portal="patient" cases={logs} /></TabsContent>
          <TabsContent value="reports">{auditPanel}</TabsContent>
        </Tabs>
        <p className="mt-4 text-center text-[11px] text-muted-foreground">Clinical decision support only. All findings require confirmation by a qualified radiologist.</p>
      </main>
      )}
    </div>
  );
}

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">{icon}{title}</h2>
      {children}
    </section>
  );
}

function Viewer({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure>
      <div className="relative aspect-square overflow-hidden rounded-md border border-border bg-viewer">{children}</div>
      <figcaption className="mt-1.5 font-mono text-[11px] text-muted-foreground">{label}</figcaption>
    </figure>
  );
}
