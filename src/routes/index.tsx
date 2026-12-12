import { createFileRoute, redirect } from "@tanstack/react-router";

// The workstation is the app's home; its sign-in gate sends signed-out visitors to /auth.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NeuroTriage AI — Head CT Stroke Detection Workstation" },
      { name: "description", content: "AI decision support for head CT stroke triage with Grad-CAM explainability and MC Dropout uncertainty." },
      { property: "og:title", content: "NeuroTriage AI — Head CT Stroke Detection Workstation" },
      { property: "og:description", content: "AI decision support for head CT stroke triage." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/workstation" });
  },
});
