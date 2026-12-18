import { useNavigate } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Activity, AlertTriangle, Brain, CheckCircle2, Download, FileUp, ListChecks, Loader2, LogOut, MessageSquareText, Search, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CLASSES, hashString, huField, needsManualReview, needsTriageTimer, priorityFor, renderGradcam,
  renderWindowed, simulatePrediction, topClass, verificationStatus, type SampleKind, type VerificationStatus,
  PIPELINE_STEPS, PIPELINE_STEP_MS,
} from "@/lib/triage";
import { downloadReportPdf, type ReportRecord } from "@/lib/report-pdf";
import { BrandLogo } from "@/components/BrandLogo";
import { PipelineProgress, usePipelineStage } from "@/components/PipelineProgress";
import { useCtUpload } from "@/hooks/use-ct-upload";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MessageCenter } from "@/components/MessageCenter";
import { canAcquireScans, patientCode } from "@/lib/portal-access";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Panel } from "@/components/Panel";
import { SectionBanner } from "@/components/SectionBanner";
import { usePhotoStart, useQuoteStart } from "@/hooks/use-quote-start";
import { sectionPhoto, type SectionName } from "@/lib/section-photos";
import { quoteFor } from "@/lib/quotes";
import { ReviewsPanel } from "@/components/Reviews";
import { PatientAssistant } from "@/components/PatientAssistant";
import { CompactPreview, ExplainPanel } from "@/components/ScanViewer";
import { Elapsed, TriageTimerPanel, WindowBadge } from "@/components/TriageTimer";
import { EngineSettingsButton, engineQuery } from "@/components/EngineSettings";

const LIST_COLS = "id,case_number,report_id,patient_id,user_id,filename,predicted_class,confidence,uncertainty_std,triage_priority,needs_manual_review,clinician_verified_label,symptom_onset_at,created_at";
type CaseRecord = ReportRecord & { user_id: string | null };
type PatientSummary = { patient_id: string | null; user_id: string | null; report_count: number | null; last_report_at: string | null; critical_count: number | null };
type ListRow = Pick<ReportRecord, "id" | "case_number" | "patient_id" | "filename" | "predicted_class" | "confidence" | "uncertainty_std" | "triage_priority" | "needs_manual_review" | "clinician_verified_label" | "created_at"> & { user_id: string | null; report_id: string | null; symptom_onset_at: string | null };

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



const PRIORITY_STYLE: Record<string, string> = {
  "STAT / CRITICAL": "bg-critical text-critical-foreground",
  URGENT: "bg-urgent text-urgent-foreground",
  ROUTINE: "bg-routine text-routine-foreground",
};

const VERIFY_STYLE: Record<VerificationStatus, string> = {
  Pending: "border-urgent/50 bg-urgent/10 text-urgent",
  Confirmed: "border-routine/50 bg-routine/10 text-routine",
  Amended: "border-primary/50 bg-primary/10 text-primary",
};

function VerifyBadge({ predicted, verified }: { predicted: string; verified: string | null }) {
  const status = verificationStatus(predicted, verified);
  return <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${VERIFY_STYLE[status]}`} title={verified ?? "Awaiting radiologist review"}>{status}</span>;
}

export function Workstation({ portal }: { portal: "patient" | "staff" }) {
  const [detailOpen, setDetailOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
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
  const { file, state: scan, choose: chooseScan, clear: clearScan } = useCtUpload();
  const quoteStart = useQuoteStart();
  const sectionQuote = (section: number) => (quoteStart === null ? null : quoteFor(quoteStart, section));
  const photoStart = usePhotoStart();
  const photoOf = (section: SectionName) => (photoStart === null ? null : sectionPhoto(section, photoStart));
  const [doneNotice, setDoneNotice] = useState<{ reportId: string; unseen: string[] } | null>(null);
  const openTab = (t: string) => { setTab(t); setDoneNotice((n) => (n ? { ...n, unseen: n.unseen.filter((x) => x !== t) } : n)); };
  const [active, setActive] = useState<CaseRecord | null>(null);
  const [search, setSearch] = useState("");
  const [prioFilter, setPrioFilter] = useState("all");
  const [verLabel, setVerLabel] = useState("");
  const [notes, setNotes] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setVerLabel(active?.clinician_verified_label ?? active?.predicted_class ?? "");
    setNotes(active?.clinician_notes ?? "");
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const analyse = async () => {
      if (!canAcquireScans(portal)) throw new Error("Staff accounts cannot upload scans or run CT triage");
      if (scan.status === "checking") throw new Error("Still checking the uploaded file");
      if (!file) throw new Error(scan.status === "rejected" ? "The uploaded file was rejected. Upload a CT scan first" : "Upload a CT scan first");
      const { mode, apiUrl } = await qc.fetchQuery(engineQuery);
      let row: Omit<ReportRecord, "id" | "case_number" | "created_at" | "patient_id" | "report_id">;
      if (mode === "live") {
        if (!file) throw new Error("Live mode needs an uploaded file");
        const fd = new FormData(); fd.append("file", file); fd.append("patient_id", myPatientId);
        let res: Response;
        try { res = await fetch(`${apiUrl.replace(/\/$/, "")}/predict`, { method: "POST", body: fd }); }
        catch { throw new Error("The analysis service is not reachable right now. Please try again shortly."); }
        if (!res.ok) throw new Error("The analysis service could not process this scan. Please try again shortly.");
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
        const name = file.name;
        const seedNum = hashString(name + myPatientId + Date.now());
        const kind: SampleKind = (["hemorrhage", "ischemic", "normal"] as const)[hashString(name) % 3] ?? "normal";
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
  };
  const runTriage = useMutation({
    // The four pipeline steps are always shown in full before the result appears.
    mutationFn: async () => (await Promise.all([analyse(), new Promise((r) => setTimeout(r, PIPELINE_STEPS.length * PIPELINE_STEP_MS))]))[0],
    onSuccess: (rec) => { setActive(rec); clearScan(); setTab("priority"); setDoneNotice({ reportId: rec.report_id ?? `#${rec.case_number}`, unseen: ["explain", "reports"] }); qc.invalidateQueries({ queryKey: logsQuery.queryKey }); toast.success(`Analysis complete: report ${rec.report_id ?? `#${rec.case_number}`} is ready`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const stage = usePipelineStage(runTriage.isPending);

  const verify = useMutation({
    mutationFn: async () => {
      if (!active) throw new Error("No active case");
      const { data, error } = await supabase.from("prediction_logs").update({ clinician_verified_label: verLabel, clinician_notes: notes || null }).eq("id", active.id).select("*").single();
      if (error) throw new Error(error.message);
      return data as unknown as CaseRecord;
    },
    onSuccess: (rec) => { setActive(rec); qc.invalidateQueries({ queryKey: logsQuery.queryKey }); qc.invalidateQueries({ queryKey: ["staff_messages"] }); toast.success(rec.user_id ? "Verification saved and sent to the patient's messages" : "Clinician verification saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function downloadPdf(id: string) {
    try {
      const rec = await fetchRecord(id); // always fresh: verification and onset time can change after the case was opened
      const backendId = rec.dicom_meta["backend_id"];
      const { mode, apiUrl } = backendId ? await qc.fetchQuery(engineQuery) : { mode: "sim" as const, apiUrl: "" };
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
    try { setActive(await fetchRecord(id)); setDetailOpen(true); if (!isStaff) openTab("priority"); } catch (e) { toast.error(e instanceof Error ? e.message : "Load failed"); }
  }

  // Patient picker in Triage Priority: choosing a report shows that report's triage priority in the section.
  async function pickReport(id: string) {
    setPickingId(id);
    try { setActive(await fetchRecord(id)); setPickerOpen(false); } catch (e) { toast.error(e instanceof Error ? e.message : "Load failed"); }
    finally { setPickingId(null); }
  }

  const filtered = useMemo(
    () => logs.filter((r) => `${r.patient_id} ${r.report_id ?? ""}`.toLowerCase().includes(search.toLowerCase()) && (prioFilter === "all" || r.triage_priority === prioFilter)),
    [logs, search, prioFilter],
  );
  const lowConfidence = active ? needsManualReview(active.confidence, active.uncertainty_std) : false;

  const priorityPanel = (
          <Panel title="Triage Priority" icon={<AlertTriangle className="size-4" />}>
            {!isStaff && <Button variant="outline" className="mb-3 w-full" onClick={() => setPickerOpen(true)}><ListChecks className="size-4" />Pick from My Reports</Button>}
            {active ? (
              <div className="space-y-3">
                <div className={`rounded-md px-4 py-3 ${PRIORITY_STYLE[active.triage_priority] ?? ""}`}>
                  <p className="font-mono text-xs opacity-80">{active.report_id ?? `CASE #${active.case_number}`} · {active.patient_id}</p>
                  <p className="text-xl font-bold tracking-wide">{active.triage_priority}</p>
                  <p className="text-sm">{active.predicted_class} · <span className="font-mono tabular-nums">{(active.confidence * 100).toFixed(1)}%</span></p>
                </div>
                {lowConfidence && (
                  <div className="flex gap-2 rounded-md border border-urgent/50 bg-urgent/10 p-3 text-sm">
                    <AlertTriangle className="size-4 shrink-0 text-urgent" />
                    <span>High model uncertainty (MC Dropout <span className="font-mono tabular-nums">σ = {active.uncertainty_std.toFixed(3)}</span>, confidence <span className="font-mono tabular-nums">{(active.confidence * 100).toFixed(1)}%</span>). Manual review required.</span>
                  </div>
                )}
                <div className="space-y-2">
                  {CLASSES.map((c) => {
                    const p = active.probabilities[c] ?? 0;
                    return (
                      <div key={c}>
                        <div className="flex justify-between text-xs"><span>{c}</span><span className="font-mono">{(p * 100).toFixed(1)}%</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-sm bg-muted">
                          <div className={`h-full ${c === "Hemorrhagic Stroke" ? "bg-critical" : c === "Ischemic Stroke" ? "bg-urgent" : "bg-routine"}`} style={{ width: `${p * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="font-mono text-[11px] text-muted-foreground">MC Dropout σ = {active.uncertainty_std.toFixed(3)}</p>
                </div>
                {!isStaff && <CompactPreview active={active} onOpenViewer={() => openTab("explain")} />}
              </div>
            ) : <p className="text-sm text-muted-foreground">{isStaff ? "No active case." : "Run an AI triage in Acquisition, or use Pick from My Reports above to see a report's triage priority."}</p>}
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
                <p className="text-[11px] text-muted-foreground">Saving sends the verified diagnosis and these notes to this patient's Messages.</p>
                <p className="flex flex-wrap items-center gap-2 text-xs"><VerifyBadge predicted={active.predicted_class} verified={active.clinician_verified_label} />
                  {active.clinician_verified_label && <span>{active.clinician_verified_label}{active.verified_at && <span className="font-mono tabular-nums"> · {new Date(active.verified_at).toLocaleString()}</span>}</span>}</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">No active case.</p>}
          </Panel>
  );
  const explainPanel = <ExplainPanel active={active} />;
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
                  <TableHead>σ</TableHead><TableHead>Verified</TableHead>{isStaff && <TableHead>Triage timer</TableHead>}<TableHead>Time</TableHead><TableHead className="text-right">PDF</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id} onClick={() => inspect(r.id)} className={`cursor-pointer ${active?.id === r.id ? "bg-primary/10" : ""}`}>
                      <TableCell className="font-mono text-xs text-ident">{r.report_id ?? `#${r.case_number}`}</TableCell>
                      <TableCell className="font-mono text-xs text-ident">{r.patient_id}</TableCell>
                      <TableCell>{r.predicted_class} <span className="font-mono text-xs text-muted-foreground">{(r.confidence * 100).toFixed(0)}%</span></TableCell>
                      <TableCell><span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${PRIORITY_STYLE[r.triage_priority] ?? ""}`}>{r.triage_priority}</span></TableCell>
                      <TableCell className={`font-mono text-xs ${r.needs_manual_review ? "text-urgent" : ""}`}>{r.uncertainty_std.toFixed(3)}</TableCell>
                      <TableCell className="text-xs"><span className="flex items-center gap-1.5"><VerifyBadge predicted={r.predicted_class} verified={r.clinician_verified_label} />
                        {r.clinician_verified_label && r.clinician_verified_label !== r.predicted_class && <span className="text-muted-foreground">{r.clinician_verified_label}</span>}</span></TableCell>
                      {isStaff && <TableCell className="text-xs">{needsTriageTimer(r.triage_priority)
                        ? <span className="flex items-center gap-1.5"><Elapsed since={r.created_at} /><WindowBadge onset={r.symptom_onset_at} /></span>
                        : <span className="text-muted-foreground">-</span>}</TableCell>}
                      <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">{new Date(r.created_at).toLocaleString()}</TableCell>
                      <TableCell className="text-right">
                        <Button size="icon" variant="ghost" aria-label={`Download PDF for report ${r.report_id ?? r.case_number}`} onClick={(e) => { e.stopPropagation(); void downloadPdf(r.id); }}><Download className="size-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filtered.length === 0 && <TableRow><TableCell colSpan={isStaff ? 9 : 8} className="py-6 text-center text-muted-foreground">{isStaff ? "No cases match." : "No reports yet. Run an AI triage to create your first report."}</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </Panel>
  );

  const doneBanner = doneNotice && (
    <div role="status" className="mb-3 flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
      <CheckCircle2 className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">Analysis complete. Report <span className="font-mono">{doneNotice.reportId}</span> is ready.</span>
      <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2" onClick={() => setDoneNotice(null)}>Dismiss</Button>
    </div>
  );
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-3 py-2">
          <div className="flex items-center gap-2">
            <BrandLogo className="size-9" />
            <div>
              <h1 className="text-base font-semibold tracking-tight text-heading">NeuroTriage AI</h1>
              <p className="text-xs text-muted-foreground">{isStaff ? "Staff Portal · All patient cases" : "Patient Portal · My scans & reports"}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {isStaff && <EngineSettingsButton />}
            {!isStaff && <Button size="sm" disabled={!active} onClick={() => active && downloadPdf(active.id)}><Download className="size-4" />Download Triage PDF</Button>}
            <span className="hidden max-w-[180px] truncate text-xs text-muted-foreground md:inline" title={email}>{email}</span>
            <ThemeToggle />
            <Button size="sm" variant="ghost" onClick={signOut}><LogOut className="size-4" />Sign out</Button>
          </div>
        </div>
      </header>

      {isStaff ? (
      <main className="mx-auto max-w-[1600px] space-y-3 p-3">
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
                    <TableCell className="font-mono text-xs text-ident">{x.patient_id}</TableCell>
                    <TableCell className="font-mono">{x.report_count ?? 0}</TableCell>
                    <TableCell className={`font-mono ${x.critical_count ? "text-critical" : ""}`}>{x.critical_count ?? 0}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">{x.last_report_at ? new Date(x.last_report_at).toLocaleString() : "-"}</TableCell>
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
          <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
            <DialogHeader>
              <DialogTitle>{active ? `${active.report_id ?? `Case #${active.case_number}`} · ${active.patient_id}` : "Patient report"}</DialogTitle>
              <DialogDescription>Stroke report, triage timer, visual explainability and private messages for this patient only.</DialogDescription>
            </DialogHeader>
            {active && <div className="grid gap-3 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="space-y-3">
                {priorityPanel}
                <TriageTimerPanel key={active.id} active={active} onSaved={(rec) => { setActive(rec); void qc.invalidateQueries({ queryKey: logsQuery.queryKey }); }} />
                {verifyPanel}
                <Button className="w-full" onClick={() => downloadPdf(active.id)}><Download className="size-4" />Download Triage PDF</Button>
              </div>
              <div className="min-w-0 space-y-3">
                {explainPanel}
                <MessageCenter key={active.id} portal="staff" activeCase={active} cases={logs} />
              </div>
            </div>}
          </DialogContent>
        </Dialog>
      </main>
      ) : (
      <main className="mx-auto max-w-[1200px] p-3">
        <Tabs value={tab} onValueChange={openTab}>
          <div className="overflow-x-auto pb-1">
            <TabsList className="h-auto w-max min-w-full justify-start gap-1 p-1">
              <TabsTrigger value="acquisition" className="gap-1.5"><FileUp className="size-4" />Acquisition</TabsTrigger>
              <TabsTrigger value="priority" className="gap-1.5"><AlertTriangle className="size-4" />Triage Priority</TabsTrigger>
              <TabsTrigger value="explain" className="gap-1.5"><Brain className="size-4" />Visual Explainability{doneNotice?.unseen.includes("explain") && <span className="size-2 rounded-full bg-primary" aria-label="New result" />}</TabsTrigger>
              <TabsTrigger value="messages" className="gap-1.5"><MessageSquareText className="size-4" />Messages</TabsTrigger>
              <TabsTrigger value="reports" className="gap-1.5"><Activity className="size-4" />My Reports{doneNotice?.unseen.includes("reports") && <span className="size-2 rounded-full bg-primary" aria-label="New result" />}</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="acquisition" className="mx-auto max-w-xl">
          <SectionBanner photo={photoOf("acquisition")} quote={sectionQuote(0)} />
          {canAcquireScans(portal) && <Panel title="Acquisition" icon={<FileUp className="size-4" />}>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void chooseScan(f); }}
                className="w-full rounded-md border border-dashed border-border bg-muted/40 p-5 text-center text-sm transition-colors hover:border-primary/60"
              >
                <FileUp className="mx-auto mb-1 size-5 text-muted-foreground" />
                {scan.status === "empty" ? <span className="text-muted-foreground">Drop or browse a CT scan (.dcm, .png, .jpg)</span> : <span className="font-mono text-xs break-all">{scan.name}</span>}
              </button>
              <input ref={fileRef} type="file" accept=".dcm,.png,.jpg,.jpeg" className="hidden" aria-label="Upload CT scan"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void chooseScan(f); }} />
              {scan.status === "checking" && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Checking that this is a CT scan…</p>}
              {scan.status === "accepted" && <p role="status" className="text-sm text-routine">CT scan confirmed. You can run the analysis.</p>}
              {scan.status === "rejected" && <p role="alert" className="rounded-md border border-critical/50 bg-critical/10 p-3 text-sm text-critical">{scan.reason}</p>}
              <Button className="w-full" onClick={() => runTriage.mutate()} disabled={runTriage.isPending || !file}>
                {runTriage.isPending ? <Loader2 className="size-4 animate-spin" /> : <Activity className="size-4" />}Run AI Triage
              </Button>
              {stage !== null && <PipelineProgress stage={stage} />}
            </div>
          </Panel>}
          </TabsContent>
          <TabsContent value="priority" className="mx-auto max-w-xl"><SectionBanner photo={photoOf("priority")} quote={sectionQuote(1)} />{doneBanner}{priorityPanel}</TabsContent>
          <TabsContent value="explain"><SectionBanner photo={photoOf("explain")} quote={sectionQuote(2)} />{doneBanner}{explainPanel}</TabsContent>
          <TabsContent value="messages" className="mx-auto max-w-3xl"><SectionBanner photo={photoOf("messages")} quote={sectionQuote(3)} /><MessageCenter portal="patient" cases={logs} /></TabsContent>
          <TabsContent value="reports"><SectionBanner photo={photoOf("reports")} quote={sectionQuote(4)} />{doneBanner}{auditPanel}</TabsContent>
        </Tabs>
        <section aria-labelledby="reviews-heading" className="mt-6 border-t border-border pt-4">
          <h2 id="reviews-heading" className="mb-3 text-sm font-semibold text-heading">Ratings and Reviews</h2>
          <ReviewsPanel />
        </section>
        <p className="mt-4 pb-24 text-center text-[11px] text-muted-foreground">Clinical decision support only. All findings require confirmation by a qualified radiologist.</p>
      </main>
      )}
      {!isStaff && <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Pick from My Reports</DialogTitle>
            <DialogDescription>Choose one of your reports to see its triage priority.</DialogDescription>
          </DialogHeader>
          {logs.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No reports yet. Run an AI triage in Acquisition to create your first report.</p> : (
            <ul className="space-y-1.5" aria-label="My reports">
              {logs.map((r) => (
                <li key={r.id}>
                  <button type="button" disabled={pickingId !== null} onClick={() => void pickReport(r.id)} aria-current={active?.id === r.id ? "true" : undefined}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors hover:border-primary/60 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:opacity-60 ${active?.id === r.id ? "border-primary/60 bg-primary/10" : "border-border"}`}>
                    <span className="min-w-0">
                      <span className="block font-mono text-xs text-ident">{r.report_id ?? `#${r.case_number}`}</span>
                      <span className="block truncate text-sm">{r.filename}</span>
                      <span className="block font-mono text-[11px] tabular-nums text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
                    </span>
                    {pickingId === r.id ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" /> : <span className="shrink-0 text-xs text-muted-foreground">{active?.id === r.id ? "Showing" : "View priority"}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>}
      {!isStaff && <PatientAssistant />}
    </div>
  );
}
