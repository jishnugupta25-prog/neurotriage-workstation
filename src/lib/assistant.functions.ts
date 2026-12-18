import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assistantInput } from "./assistant";
import { answerPatientQuestion, type ReportBrief } from "./assistant.server";

/** Signed-in patients only. The assistant sees just the caller's own latest reports (row-level security applies). */
export const askAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => assistantInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows } = await context.supabase.from("prediction_logs")
      .select("report_id,predicted_class,confidence,triage_priority,needs_manual_review,clinician_verified_label,created_at")
      .eq("user_id", context.userId).order("created_at", { ascending: false }).limit(5);
    return answerPatientQuestion(data.messages, (rows ?? []) as ReportBrief[]);
  });
