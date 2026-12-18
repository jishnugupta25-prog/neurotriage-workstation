import type React from "react";
import { useEffect, useState } from "react";
import { Brain, Columns2, SplitSquareHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel } from "@/components/Panel";
import {
  WINDOWS, estimateActivation, hashString, huField, renderGradcam, renderWindowed, rewindowImage,
  type ActivationEstimate, type SampleKind, type WindowSpec,
} from "@/lib/triage";
import type { ReportRecord } from "@/lib/report-pdf";

type TopSlice = { rank: number; slice_index: number; stroke_prob: number; original_b64?: string; gradcam_b64?: string };
type Preset = keyof typeof WINDOWS | "rgb" | "custom";
type Source = { hu?: Float32Array; base: string; cam: string };

const dataUrl = (b64: string) => (!b64 || b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`);
const topSlices = (rec: ReportRecord | null) => (rec?.dicom_meta["top_slices"] as TopSlice[] | undefined) ?? [];

/** Images for one case and slice: the windowed CT, its Grad-CAM map and the region estimate. */
function useCaseImages(active: ReportRecord | null, rank: number, rgb: boolean, wl: number, ww: number) {
  const [source, setSource] = useState<Source | null>(null);
  const [estimate, setEstimate] = useState<ActivationEstimate | null>(null);
  const [ct, setCt] = useState("");

  useEffect(() => {
    setEstimate(null);
    if (!active) { setSource(null); return; }
    let cancelled = false;
    const meta = active.dicom_meta;
    const kind = meta["seed"];
    let next: Source;
    if (typeof kind === "string") {
      const seedNum = typeof meta["seed_num"] === "number" ? meta["seed_num"] : hashString(active.patient_id);
      const { hu, lesion } = huField(kind as SampleKind, seedNum, rank);
      next = { hu, base: renderWindowed(hu, "brain"), cam: renderGradcam(kind as SampleKind, lesion) };
    } else {
      const s = topSlices(active).find((x) => x.rank === rank);
      next = { base: dataUrl(s?.original_b64 || active.original_b64), cam: dataUrl(s?.gradcam_b64 || active.gradcam_b64) };
    }
    setSource(next);
    if (next.base && next.cam) {
      estimateActivation(next.base, next.cam).then((e) => { if (!cancelled) setEstimate(e); }).catch(() => undefined);
    }
    return () => { cancelled = true; };
  }, [active, rank]);

  useEffect(() => {
    if (!source?.base) { setCt(""); return; }
    let cancelled = false;
    const spec: WindowSpec = rgb ? "rgb" : { wl, ww };
    if (source.hu) setCt(renderWindowed(source.hu, spec));
    else rewindowImage(source.base, spec).then((u) => { if (!cancelled) setCt(u); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [source, rgb, wl, ww]);

  return { ct, cam: source?.cam ?? "", estimate };
}

function EstimateLine({ estimate }: { estimate: ActivationEstimate | null }) {
  if (!estimate) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="region-estimate">
      <span className="font-medium text-foreground">Affected region estimate: </span>
      {estimate.found
        ? <>{estimate.hemisphere} • ~{estimate.roiPercent.toFixed(1)}% ROI activation area</>
        : "No focal activation region"}
    </p>
  );
}

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-md border border-border bg-viewer">{children}</div>
      <figcaption className="mt-1.5 font-mono text-[11px] text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function Overlay({ ct, cam, opacity }: { ct: string; cam: string; opacity: number }) {
  return (
    <>
      <img src={ct} alt="" className="absolute inset-0 size-full object-contain" />
      {cam && <img src={cam} alt="Grad-CAM heatmap" className="absolute inset-0 size-full object-contain mix-blend-screen" style={{ opacity: opacity / 100 }} />}
    </>
  );
}

/** Small CT + Grad-CAM pair shown under the verdict, so the proof sits on the same screen. */
export function CompactPreview({ active, onOpenViewer }: { active: ReportRecord; onOpenViewer: () => void }) {
  const { ct, cam, estimate } = useCaseImages(active, 1, false, WINDOWS.brain.wl, WINDOWS.brain.ww);
  if (!ct) return null;
  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="compact-preview">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="min-w-0 truncate text-xs font-medium">Most abnormal slice</p>
        <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2" onClick={onOpenViewer}><Brain className="size-4" />Open full viewer</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Frame label="CT scan"><img src={ct} alt="Axial CT slice" className="size-full object-contain" /></Frame>
        <Frame label="AI heatmap"><Overlay ct={ct} cam={cam} opacity={55} /></Frame>
      </div>
      <EstimateLine estimate={estimate} />
    </div>
  );
}

function SliderRow({ id, label, value, min, max, unit, onChange, disabled }: { id: string; label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
      <Label id={id} className="w-32 shrink-0 text-xs">{label}</Label>
      <Slider value={[value]} onValueChange={(v) => onChange(v[0] ?? value)} min={min} max={max} step={1} thumbLabel={label} {...(disabled ? { disabled: true } : {})} />
      <span className="w-14 text-right font-mono text-xs">{value}{unit}</span>
    </div>
  );
}

export function ExplainPanel({ active }: { active: ReportRecord | null }) {
  const [rank, setRank] = useState(1);
  const [preset, setPreset] = useState<Preset>("brain");
  const [wl, setWl] = useState<number>(WINDOWS.brain.wl);
  const [ww, setWw] = useState<number>(WINDOWS.brain.ww);
  const [opacity, setOpacity] = useState(55);
  const [layout, setLayout] = useState<"side" | "compare">("side");
  const [split, setSplit] = useState(50);
  useEffect(() => { setRank(1); }, [active?.id]);

  const { ct, cam, estimate } = useCaseImages(active, rank, preset === "rgb", wl, ww);
  const slices = topSlices(active);
  const windowLabel = preset === "rgb" ? "3-Channel Composite RGB" : `WL:${wl} WW:${ww}`;

  function choosePreset(v: Preset) {
    setPreset(v);
    if (v !== "rgb" && v !== "custom") { setWl(WINDOWS[v].wl); setWw(WINDOWS[v].ww); }
  }

  return (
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
        <Select value={preset} onValueChange={(v) => choosePreset(v as Preset)}>
          <SelectTrigger className="w-[270px]" aria-label="HU window"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(Object.keys(WINDOWS) as (keyof typeof WINDOWS)[]).map((k) => <SelectItem key={k} value={k}>{WINDOWS[k].label}</SelectItem>)}
            <SelectItem value="rgb">3-Channel Composite RGB</SelectItem>
            <SelectItem value="custom">Custom window (sliders)</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Viewer layout">
          <Button size="sm" variant={layout === "side" ? "default" : "ghost"} aria-pressed={layout === "side"} onClick={() => setLayout("side")}><Columns2 className="size-4" />Side by side</Button>
          <Button size="sm" variant={layout === "compare" ? "default" : "ghost"} aria-pressed={layout === "compare"} onClick={() => setLayout("compare")}><SplitSquareHorizontal className="size-4" />Compare</Button>
        </div>
      </div>

      <div className="mb-3 grid gap-x-6 gap-y-2 md:grid-cols-2">
        <SliderRow id="wl-label" label="Window level (WL)" value={wl} min={-20} max={120} unit=" HU" disabled={preset === "rgb"} onChange={(v) => { setWl(v); setPreset("custom"); }} />
        <SliderRow id="ww-label" label="Window width (WW)" value={ww} min={1} max={400} unit=" HU" disabled={preset === "rgb"} onChange={(v) => { setWw(v); setPreset("custom"); }} />
        <SliderRow id="opacity-label" label="Grad-CAM opacity" value={opacity} min={0} max={100} unit="%" onChange={setOpacity} />
        <div className="flex items-center"><EstimateLine estimate={estimate} /></div>
      </div>

      {layout === "side" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Frame label={`Axial CT · ${windowLabel}`}>{ct && <img src={ct} alt="Windowed axial CT slice" className="size-full object-contain" />}</Frame>
          <Frame label="Grad-CAM Spatial Lesion Heatmap">{ct && <Overlay ct={ct} cam={cam} opacity={opacity} />}</Frame>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <Frame label={`Drag the divider · left: raw CT (${windowLabel}) · right: AI activation`}>
            {ct && <>
              <img src={ct} alt="Raw axial CT slice" className="absolute inset-0 size-full object-contain" />
              <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }} data-testid="compare-overlay"><Overlay ct={ct} cam={cam} opacity={opacity} /></div>
              <span className="absolute top-2 left-2 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">Raw CT</span>
              <span className="absolute top-2 right-2 rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">AI activation</span>
              <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary" style={{ left: `${split}%` }}>
                <span className="absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-primary bg-background text-primary"><SplitSquareHorizontal className="size-4" /></span>
              </div>
              <input type="range" min={0} max={100} step={1} value={split} onChange={(e) => setSplit(Number(e.target.value))}
                aria-label="Compare divider position" className="absolute inset-0 size-full cursor-ew-resize opacity-0" />
            </>}
          </Frame>
        </div>
      )}
    </Panel>
  );
}
