import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Brain, Columns2, Flame, SplitSquareHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel } from "@/components/Panel";
import {
  WINDOWS, estimateActivation, frameToPixel, hashString, huField, huFromGray, renderGradcam, renderWindowed, rewindowImage, viewerShortcut,
  type ActivationEstimate, type SampleKind, type WindowSpec,
} from "@/lib/triage";
import type { ReportRecord } from "@/lib/report-pdf";

type TopSlice = { rank: number; slice_index: number; stroke_prob: number; original_b64?: string; gradcam_b64?: string };
type Preset = keyof typeof WINDOWS | "rgb" | "custom";
type Source = { hu?: Float32Array; base: string; cam: string };
/** HU value per pixel of the displayed slice, used by the cursor readout. */
type HuGrid = { w: number; h: number; hu: Float32Array };
type Corners = { tl: string[]; tr: string[]; bl: string[]; br: string[] };

const dataUrl = (b64: string) => (!b64 || b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`);
const topSlices = (rec: ReportRecord | null) => (rec?.dicom_meta["top_slices"] as TopSlice[] | undefined) ?? [];

/** Images for one case and slice: the windowed CT, its Grad-CAM map and the region estimate. */
function useCaseImages(active: ReportRecord | null, rank: number, rgb: boolean, wl: number, ww: number) {
  const [source, setSource] = useState<Source | null>(null);
  const [estimate, setEstimate] = useState<ActivationEstimate | null>(null);
  const [ct, setCt] = useState("");
  const [grid, setGrid] = useState<HuGrid | null>(null);

  useEffect(() => {
    setEstimate(null);
    setGrid(null);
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
    if (next.hu) setGrid({ w: Math.sqrt(next.hu.length), h: Math.sqrt(next.hu.length), hu: next.hu });
    else if (next.base) {
      // Stored 8-bit image: estimate HU from the gray level of the brain-windowed slice.
      const im = new Image();
      im.onload = () => {
        if (cancelled) return;
        const c = document.createElement("canvas");
        c.width = im.naturalWidth; c.height = im.naturalHeight;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        const hu = new Float32Array(c.width * c.height);
        for (let i = 0; i < hu.length; i++) hu[i] = huFromGray(d[i * 4] ?? 0, WINDOWS.brain.wl, WINDOWS.brain.ww);
        setGrid({ w: c.width, h: c.height, hu });
      };
      im.src = next.base;
    }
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

  return { ct, cam: source?.cam ?? "", estimate, grid };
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

const cornerClass = "pointer-events-none absolute z-10 font-mono text-[10px] leading-tight tabular-nums text-viewer-foreground/75";

/** One viewport: black frame, DICOM-style corner text, and a crosshair with pixel / HU readout under the cursor. */
function Frame({ label, children, corners, grid, empty }: { label: string; children?: React.ReactNode; corners?: Corners; grid?: HuGrid | null; empty?: boolean }) {
  const [hover, setHover] = useState<{ fx: number; fy: number; x: number; y: number; hu: number } | null>(null);
  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (!grid) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = e.clientX - rect.left, fy = e.clientY - rect.top;
    const px = frameToPixel(fx, fy, rect.width, rect.height, grid.w, grid.h);
    setHover(px ? { fx, fy, x: px.x, y: px.y, hu: Math.round(grid.hu[px.y * grid.w + px.x] ?? 0) } : null);
  }
  return (
    <figure className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-md border border-border bg-viewer" onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {empty ? (
          <div className="viewer-grid absolute inset-0 flex items-center justify-center p-4 text-center">
            <p className="font-mono text-xs tracking-wide text-viewer-foreground/75">Awaiting CT Series Upload</p>
          </div>
        ) : children}
        {!empty && corners && <>
          <div className={`${cornerClass} top-1.5 left-2`}>{corners.tl.map((t) => <p key={t}>{t}</p>)}</div>
          <div className={`${cornerClass} top-1.5 right-2 text-right`}>{corners.tr.map((t) => <p key={t}>{t}</p>)}</div>
          <div className={`${cornerClass} bottom-1.5 left-2`}>
            {hover && <p data-testid="hover-readout" className="text-viewer-foreground">X {hover.x} Y {hover.y} | ~{hover.hu} HU</p>}
            {corners.bl.map((t) => <p key={t}>{t}</p>)}
          </div>
          <div className={`${cornerClass} right-2 bottom-1.5 text-right`}>{corners.br.map((t) => <p key={t}>{t}</p>)}</div>
        </>}
        {!empty && hover && <>
          <span className="pointer-events-none absolute inset-y-0 w-px bg-viewer-foreground/40" style={{ left: hover.fx }} aria-hidden />
          <span className="pointer-events-none absolute inset-x-0 h-px bg-viewer-foreground/40" style={{ top: hover.fy }} aria-hidden />
        </>}
      </div>
      <figcaption className="mt-1.5 font-mono text-[11px] text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function Overlay({ ct, cam, opacity }: { ct: string; cam: string; opacity: number }) {
  return (
    <>
      <img src={ct} alt="" className="absolute inset-0 size-full object-contain" />
      {cam && opacity > 0 && <img src={cam} alt="Grad-CAM heatmap" className="absolute inset-0 size-full object-contain mix-blend-screen" style={{ opacity: opacity / 100 }} />}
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
      <span className="w-14 text-right font-mono text-xs tabular-nums">{value}{unit}</span>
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
  const [camOn, setCamOn] = useState(true);
  useEffect(() => { setRank(1); }, [active?.id]);

  const { ct, cam, estimate, grid } = useCaseImages(active, rank, preset === "rgb", wl, ww);
  const shown = camOn ? opacity : 0;
  const slices = topSlices(active);
  const windowLabel = preset === "rgb" ? "3-Channel Composite RGB" : `WL:${wl} WW:${ww}`;

  function choosePreset(v: Preset) {
    setPreset(v);
    if (v !== "rgb" && v !== "custom") { setWl(WINDOWS[v].wl); setWw(WINDOWS[v].ww); }
  }

  const choose = useRef(choosePreset);
  choose.current = choosePreset;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) && !(t instanceof HTMLInputElement && t.type === "range")) return;
      const shortcut = viewerShortcut(e.key);
      if (!shortcut) return;
      e.preventDefault();
      if (shortcut.type === "preset") choose.current(shortcut.preset);
      else setCamOn((v) => !v);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const meta = active?.dicom_meta ?? {};
  const slice = slices.find((x) => x.rank === rank);
  const thickness = typeof meta["slice_thickness"] === "string" ? meta["slice_thickness"].replace(/\s+/g, "") : "5.0mm";
  const kvp = typeof meta["kvp"] === "number" ? meta["kvp"] : 120;
  const fov = typeof meta["fov_mm"] === "number" ? meta["fov_mm"] : 220;
  const corners: Corners = {
    tl: [active?.patient_id || "UNKNOWN", "STUDY: NCCT HEAD"],
    tr: [`TOP #${rank}${slice ? ` IMG ${slice.slice_index}` : ""}`, `SLICE: ${thickness}`],
    bl: [preset === "rgb" ? "WL / WW: RGB COMPOSITE" : `WL: ${wl} / WW: ${ww}`],
    br: [`kVp: ${kvp} | FOV: ${fov}mm`],
  };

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
          <Button size="sm" variant={layout === "compare" ? "default" : "ghost"} aria-pressed={layout === "compare"} onClick={() => setLayout("compare")}><SplitSquareHorizontal className="size-4" />Split compare</Button>
        </div>
        <Button size="sm" variant={camOn ? "secondary" : "outline"} aria-pressed={camOn} onClick={() => setCamOn((v) => !v)}><Flame className="size-4" />Grad-CAM {camOn ? "on" : "off"}</Button>
      </div>

      <div className="mb-3 grid gap-x-6 gap-y-2 md:grid-cols-2">
        <SliderRow id="wl-label" label="Window level (WL)" value={wl} min={-20} max={120} unit=" HU" disabled={preset === "rgb"} onChange={(v) => { setWl(v); setPreset("custom"); }} />
        <SliderRow id="ww-label" label="Window width (WW)" value={ww} min={1} max={400} unit=" HU" disabled={preset === "rgb"} onChange={(v) => { setWw(v); setPreset("custom"); }} />
        <SliderRow id="opacity-label" label="Grad-CAM opacity" value={opacity} min={0} max={100} unit="%" onChange={setOpacity} />
        <div className="flex items-center"><EstimateLine estimate={estimate} /></div>
      </div>

      {layout === "side" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Frame label={`Axial CT · ${windowLabel}`} corners={corners} grid={grid} empty={!ct}><img src={ct} alt="Windowed axial CT slice" className="size-full object-contain" /></Frame>
          <Frame label="Grad-CAM Spatial Lesion Heatmap" corners={corners} grid={grid} empty={!ct}><Overlay ct={ct} cam={cam} opacity={shown} /></Frame>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <Frame label={`Drag the divider · left: original CT (${windowLabel}) · right: Grad-CAM`} corners={corners} grid={grid} empty={!ct}>
            <img src={ct} alt="Original axial CT slice" className="absolute inset-0 size-full object-contain" />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }} data-testid="compare-overlay"><Overlay ct={ct} cam={cam} opacity={shown} /></div>
            <span className="pointer-events-none absolute top-10 -translate-x-full pr-2 font-mono text-[10px] text-viewer-foreground/75" style={{ left: `${split}%` }}>ORIGINAL</span>
            <span className="pointer-events-none absolute top-10 pl-2 font-mono text-[10px] text-viewer-foreground/75" style={{ left: `${split}%` }}>GRAD-CAM</span>
            <div className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-viewer-foreground" style={{ left: `${split}%` }}>
              <span className="absolute top-1/2 left-1/2 flex h-9 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-sm border border-viewer-foreground bg-viewer text-viewer-foreground"><SplitSquareHorizontal className="size-3" /></span>
            </div>
            <input type="range" min={0} max={100} step={1} value={split} onChange={(e) => setSplit(Number(e.target.value))}
              aria-label="Compare divider position" className="absolute inset-0 z-20 size-full cursor-ew-resize opacity-0" />
          </Frame>
        </div>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2 font-mono text-[10px] text-muted-foreground" data-testid="shortcut-hints">
        <span><kbd className="rounded-sm border border-border px-1">1</kbd> Brain</span>
        <span><kbd className="rounded-sm border border-border px-1">2</kbd> Subdural</span>
        <span><kbd className="rounded-sm border border-border px-1">3</kbd> Stroke</span>
        <span><kbd className="rounded-sm border border-border px-1">G</kbd> Grad-CAM on/off</span>
        <span>Hover: pixel / HU</span>
      </p>
    </Panel>
  );
}
