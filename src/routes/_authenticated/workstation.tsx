import { createFileRoute } from "@tanstack/react-router";
import { Workstation, logsQuery } from "@/components/Workstation";

export const Route = createFileRoute("/_authenticated/workstation")({
  head: () => ({
    meta: [
      { title: "My Scans & Reports — NeuroTriage AI" },
      { name: "description", content: "Run AI stroke triage on your head CT scans and download your own reports." },
      { property: "og:title", content: "My Scans & Reports — NeuroTriage AI" },
      { property: "og:description", content: "Patient portal for NeuroTriage AI head CT stroke triage." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(logsQuery),
  component: () => <Workstation portal="patient" />,
});
