import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Workstation, logsQuery } from "@/components/Workstation";

// UI gate only; the database's access rules are what actually limit non-staff to their own cases.
export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({
    meta: [
      { title: "Staff Portal — NeuroTriage AI" },
      { name: "description", content: "Staff audit log of all patient head CT triage cases, images and reports." },
      { property: "og:title", content: "Staff Portal — NeuroTriage AI" },
      { property: "og:description", content: "Staff portal for NeuroTriage AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: async () => {
    const { data: u } = await supabase.auth.getUser();
    const { data } = await supabase.rpc("has_role", { _user_id: u.user?.id ?? "", _role: "staff" });
    if (!data) throw redirect({ to: "/workstation" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(logsQuery),
  component: () => <Workstation portal="staff" />,
});
