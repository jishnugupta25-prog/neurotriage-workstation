import { useEffect, useState } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export type EngineMode = "live" | "sim";
export type EngineSetting = { mode: EngineMode; apiUrl: string };

/**
 * What a scan needs to run: the active engine, and the server address only while live mode is on.
 * Comes from the `inference_engine()` database function; the settings table itself is readable by staff only.
 */
export const engineQuery = queryOptions({
  queryKey: ["app_settings"],
  staleTime: 15_000,
  queryFn: async (): Promise<EngineSetting> => {
    const { data, error } = await supabase.rpc("inference_engine");
    if (error) throw new Error("The analysis service settings could not be loaded. Please try again shortly.");
    const row = data[0];
    return { mode: row?.inference_mode === "live" ? "live" : "sim", apiUrl: row?.api_url ?? "" };
  },
});

/** Full setting, including the saved server address in sandbox mode. Staff only (RLS). */
const staffEngineQuery = queryOptions({
  queryKey: ["app_settings", "staff"],
  staleTime: 15_000,
  queryFn: async (): Promise<EngineSetting> => {
    const { data, error } = await supabase.from("app_settings").select("inference_mode,api_url").single();
    if (error) throw new Error(error.message);
    return { mode: data.inference_mode === "live" ? "live" : "sim", apiUrl: data.api_url };
  },
});

const urlSchema = z.string().trim().url("Enter a full server address, starting with http:// or https://").max(300, "Address is too long");

export function EngineSettingsButton() {
  const qc = useQueryClient();
  const { data } = useQuery(staffEngineQuery);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<EngineMode>("sim");
  const [apiUrl, setApiUrl] = useState("");
  useEffect(() => { if (open && data) { setMode(data.mode); setApiUrl(data.apiUrl); } }, [open, data]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = urlSchema.safeParse(apiUrl);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid address");
      const { error } = await supabase.from("app_settings").update({ inference_mode: mode, api_url: parsed.data, updated_at: new Date().toISOString() }).eq("id", true);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: engineQuery.queryKey }); setOpen(false); toast.success("Inference engine updated for all patient scans"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <span className={`size-2 rounded-full ${data?.mode === "live" ? "bg-routine" : "bg-urgent"}`} aria-hidden />
          Inference Engine: {data ? (data.mode === "live" ? "Live FastAPI" : "Demo Sandbox") : "…"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Inference Engine</DialogTitle>
          <DialogDescription>Choose where predictions come from. This applies to every patient scan and is not shown in the patient portal.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={mode} onValueChange={(v) => setMode(v as EngineMode)} className="gap-3">
          <Label className="flex items-start gap-3 rounded-md border border-border p-3"><RadioGroupItem value="live" className="mt-0.5" />
            <span><span className="block font-medium">Live FastAPI</span><span className="text-xs text-muted-foreground">Scans are sent to your PyTorch DenseNet-121 server.</span></span></Label>
          <Label className="flex items-start gap-3 rounded-md border border-border p-3"><RadioGroupItem value="sim" className="mt-0.5" />
            <span><span className="block font-medium">Demo Sandbox</span><span className="text-xs text-muted-foreground">Synthetic axial CT slices and Grad-CAM overlays, generated in the browser.</span></span></Label>
        </RadioGroup>
        <div className="space-y-1.5">
          <Label htmlFor="api">Server address</Label>
          <Input id="api" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} maxLength={300} className="font-mono text-xs" />
        </div>
        <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
