import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { PIPELINE_STEPS, pipelineStage } from "@/lib/triage";

/** Step shown while an analysis is running; null when idle. */
export function usePipelineStage(running: boolean): number | null {
  const [stage, setStage] = useState<number | null>(null);
  useEffect(() => {
    if (!running) { setStage(null); return; }
    const started = Date.now();
    setStage(0);
    const timer = window.setInterval(() => setStage(pipelineStage(Date.now() - started)), 100);
    return () => window.clearInterval(timer);
  }, [running]);
  return stage;
}

export function PipelineProgress({ stage }: { stage: number }) {
  return (
    <ol role="status" aria-label="Analysis pipeline" data-testid="pipeline" className="divide-y divide-border rounded-md border border-border bg-muted/40">
      {PIPELINE_STEPS.map((label, i) => {
        const state = i < stage ? "done" : i === stage ? "active" : "pending";
        return (
          <li key={label} data-state={state} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-xs ${state === "pending" ? "text-muted-foreground" : ""}`}>
            <span className="font-mono tabular-nums text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
            <span className={`min-w-0 truncate ${state === "active" ? "font-medium" : ""}`}>{label}</span>
            <span className="flex w-16 shrink-0 items-center justify-end gap-1 font-mono text-[10px] uppercase">
              {state === "done" && <><Check className="size-3.5 text-routine" />Done</>}
              {state === "active" && <><Loader2 className="size-3.5 animate-spin text-primary" />Run</>}
              {state === "pending" && "Queue"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
