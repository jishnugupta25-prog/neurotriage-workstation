import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, MessageSquareText, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export type MessageCase = {
  id: string;
  case_number: number;
  report_id?: string | null;
  patient_id: string;
  user_id?: string | null;
};

type StaffMessage = Tables<"staff_messages">;

export function MessageCenter({
  portal,
  activeCase,
  cases,
}: {
  portal: "patient" | "staff";
  activeCase?: MessageCase | null;
  cases: MessageCase[];
}) {
  const isStaff = portal === "staff";
  const qc = useQueryClient();
  const [message, setMessage] = useState("");
  const queryKey = ["staff_messages", portal, isStaff ? activeCase?.id ?? "none" : "mine"] as const;

  const messagesQuery = useQuery({
    queryKey,
    enabled: isStaff ? Boolean(activeCase?.id) : true,
    refetchInterval: 5000,
    queryFn: async (): Promise<StaffMessage[]> => {
      let query = supabase.from("staff_messages").select("*").order("created_at", { ascending: false }).limit(100);
      if (isStaff && activeCase) query = query.eq("case_id", activeCase.id);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const send = useMutation({
    mutationFn: async () => {
      if (!isStaff || !activeCase?.user_id) throw new Error("Select a report linked to a patient account");
      const body = message.trim();
      if (!body) throw new Error("Write a message before sending");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Your session has expired. Please sign in again.");
      const { error } = await supabase.from("staff_messages").insert({
        case_id: activeCase.id,
        patient_user_id: activeCase.user_id,
        staff_user_id: auth.user.id,
        message: body,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      setMessage("");
      await qc.invalidateQueries({ queryKey: ["staff_messages"] });
      toast.success(`Private message sent to ${activeCase?.patient_id ?? "the patient"}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const messages = messagesQuery.data ?? [];
  const caseNumber = (caseId: string) => { const c = cases.find((item) => item.id === caseId); return c ? c.report_id ?? `Case #${c.case_number}` : undefined; };

  return (
    <section className="rounded-lg border border-border bg-card p-4" aria-label={isStaff ? "Private patient messaging" : "Messages from your care team"}>
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        <MessageSquareText className="size-4" />
        {isStaff ? "Private Message to Patient" : "Messages from Your Care Team"}
      </h2>

      {isStaff && (
        <div className="mb-4 space-y-3">
          {activeCase ? (
            <>
              <div className="flex items-start gap-2 rounded-md border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground">
                <LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" />
                <p>Only <span className="font-medium text-foreground">{activeCase.patient_id}</span> and authorized staff can see this conversation about {activeCase.report_id ?? `Case #${activeCase.case_number}`}.</p>
              </div>
              {activeCase.user_id ? (
                <form onSubmit={(event: React.FormEvent) => { event.preventDefault(); send.mutate(); }} className="space-y-2">
                  <Label htmlFor="patient-message">Custom message</Label>
                  <Textarea
                    id="patient-message"
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder="Explain the report, next steps, or follow-up instructions…"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-muted-foreground">{message.length}/2000</span>
                    <Button type="submit" size="sm" disabled={send.isPending || !message.trim()}>
                      <Send className="size-4" />{send.isPending ? "Sending…" : "Send privately"}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-urgent">This older case is not linked to a patient account, so private messaging is unavailable.</p>
              )}
            </>
          ) : <p className="text-sm text-muted-foreground">Select a report in the diagnostic log to message its patient.</p>}
        </div>
      )}

      <div className="space-y-2" aria-live="polite">
        {messagesQuery.isPending && <p className="text-sm text-muted-foreground">Loading messages…</p>}
        {messagesQuery.error && <p role="alert" className="text-sm text-destructive">Messages could not be loaded. Please try again shortly.</p>}
        {!messagesQuery.isPending && !messagesQuery.error && messages.length === 0 && (
          <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
            {isStaff ? "No messages have been sent for this case." : "No messages yet. Guidance from your care team about your reports will appear here."}
          </p>
        )}
        {messages.map((item) => (
          <article key={item.id} className="rounded-md border border-border bg-muted/35 p-3">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
              <span className="font-medium text-primary">
                {isStaff ? "You" : "NeuroTriage care team"}
                {!isStaff && caseNumber(item.case_id) !== undefined ? ` · ${caseNumber(item.case_id)}` : ""}
              </span>
              <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{item.message}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
