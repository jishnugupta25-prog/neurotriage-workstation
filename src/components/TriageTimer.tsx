import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Timer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/Panel";
import { formatElapsed, needsTriageTimer, thrombolysisWindow } from "@/lib/triage";

/** Current time, ticking each second; null until the browser has mounted. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Elapsed({ since, className }: { since: string; className?: string }) {
  const now = useNow();
  return <span className={`font-mono tabular-nums ${className ?? ""}`}>{now === null ? "--:--:--" : formatElapsed(now - new Date(since).getTime())}</span>;
}

/** Compact status for the audit log: timer since upload plus the window flag when onset is known. */
export function WindowBadge({ onset }: { onset: string | null | undefined }) {
  const now = useNow();
  if (!onset || now === null) return null;
  const w = thrombolysisWindow(new Date(onset).getTime(), now);
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${w.inside ? "border-routine/50 bg-routine/10 text-routine" : "border-critical/50 bg-critical/10 text-critical"}`}>
      {w.inside ? "In 4.5 h window" : "Window passed"}
    </span>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

type TimerCase = { id: string; created_at: string; triage_priority: string; predicted_class: string; symptom_onset_at?: string | null };

export function TriageTimerPanel<T extends TimerCase>({ active, onSaved }: { active: T; onSaved: (rec: T) => void }) {
  const now = useNow();
  const [onset, setOnset] = useState(active.symptom_onset_at ? toLocalInput(active.symptom_onset_at) : "");
  useEffect(() => { setOnset(active.symptom_onset_at ? toLocalInput(active.symptom_onset_at) : ""); }, [active.id, active.symptom_onset_at]);

  const save = useMutation({
    mutationFn: async (value: string | null) => {
      if (value !== null) {
        const t = new Date(value).getTime();
        if (!Number.isFinite(t)) throw new Error("Enter a valid date and time");
        if (t > Date.now()) throw new Error("Symptom onset cannot be in the future");
      }
      const { data, error } = await supabase.from("prediction_logs")
        .update({ symptom_onset_at: value === null ? null : new Date(value).toISOString() }).eq("id", active.id).select("*").single();
      if (error) throw new Error(error.message);
      return data as unknown as T;
    },
    onSuccess: (rec) => { onSaved(rec); toast.success(rec.symptom_onset_at ? "Symptom onset time saved" : "Symptom onset time cleared"); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!needsTriageTimer(active.triage_priority)) return null;
  const w = active.symptom_onset_at && now !== null ? thrombolysisWindow(new Date(active.symptom_onset_at).getTime(), now) : null;

  return (
    <Panel title="Elapsed Triage Timer" icon={<Timer className="size-4" />}>
      <div className="space-y-3">
        <div>
          <Elapsed since={active.created_at} className="text-2xl font-semibold" />
          <p className="text-xs text-muted-foreground">since scan upload (<span className="font-mono tabular-nums">{new Date(active.created_at).toLocaleString()}</span>)</p>
        </div>
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); if (onset) save.mutate(onset); }}>
          <Label htmlFor="onset">Symptom onset time (optional)</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input id="onset" type="datetime-local" value={onset} onChange={(e) => setOnset(e.target.value)} className="min-w-0" />
            <Button type="submit" variant="secondary" className="shrink-0" disabled={save.isPending || !onset}>Save</Button>
          </div>
          {active.symptom_onset_at && <Button type="button" variant="ghost" size="sm" className="h-7 px-2" disabled={save.isPending} onClick={() => save.mutate(null)}>Clear onset time</Button>}
        </form>
        {w ? (
          <div role="status" data-testid="window-flag" className={`rounded-md border p-3 text-sm ${w.inside ? "border-routine/50 bg-routine/10" : "border-critical/50 bg-critical/10"}`}>
            <p className={`font-semibold ${w.inside ? "text-routine" : "text-critical"}`}>{w.inside ? "Inside the 4.5-hour thrombolytic window" : "Outside the 4.5-hour thrombolytic window"}</p>
            <p className="font-mono text-xs tabular-nums text-muted-foreground">
              {formatElapsed(w.elapsedMs)} since onset{w.inside ? ` · ${formatElapsed(w.remainingMs)} remaining` : ""}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Add the symptom onset time to check the 4.5-hour thrombolytic window.</p>
        )}
        {active.predicted_class === "Hemorrhagic Stroke" && <p className="text-xs text-urgent">AI finding is hemorrhagic: thrombolysis is contraindicated unless a radiologist rules out bleeding.</p>}
      </div>
    </Panel>
  );
}
