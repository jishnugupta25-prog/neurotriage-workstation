import type React from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import brainPhoto from "@/assets/neurotriage-brain-photo.jpg.asset.json";
import clinicianPhoto from "@/assets/neurotriage-clinician-photo.jpg.asset.json";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in — NeuroTriage AI" },
      { name: "description", content: "Sign in or create an account to use the NeuroTriage AI stroke triage workstation." },
      { property: "og:title", content: "Sign in — NeuroTriage AI" },
      { property: "og:description", content: "Sign in to the NeuroTriage AI workstation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: (await isStaff(data.user.id)) ? "/staff" : "/workstation" });
  },
  component: AuthPage,
});

async function isStaff(userId: string): Promise<boolean> {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "staff" });
  return data === true;
}

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

function AuthPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [paused, setPaused] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details"); return; }
    setBusy(true);
    try {
      if (tab === "staff") {
        const { data, error: err } = await supabase.auth.signInWithPassword(parsed.data);
        if (err) { setError(err.message === "Invalid login credentials" ? "Wrong email or password." : err.message); return; }
        if (!(await isStaff(data.user.id))) {
          await supabase.auth.signOut();
          setError("This account does not have staff access. Use the Patient sign in tab.");
          return;
        }
        void navigate({ to: "/staff", replace: true });
      } else if (tab === "signin") {
        const { data, error: err } = await supabase.auth.signInWithPassword(parsed.data);
        if (err) { setError(err.message === "Invalid login credentials" ? "Wrong email or password." : err.message); return; }
        const staff = await isStaff(data.user.id);
        void navigate({ to: staff ? "/staff" : "/workstation", replace: true });
      } else {
        const { data, error: err } = await supabase.auth.signUp({ ...parsed.data, options: { emailRedirectTo: window.location.origin } });
        if (err) { setError(err.message); return; }
        if (data.session) { void navigate({ to: "/workstation", replace: true }); return; }
        setSentTo(parsed.data.email);
        toast.success("Check your email to confirm your account");
      }
    } finally { setBusy(false); }
  }

  const tabClass = "rounded-none border-b-2 border-transparent bg-transparent px-0 pb-2.5 text-[15px] font-medium text-muted-foreground shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none";

  return (
    <div className="min-h-screen bg-background font-ui md:grid md:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
      <section className={`auth-visual dark relative hidden text-foreground min-h-screen overflow-hidden md:block ${paused ? "auth-paused" : ""}`} aria-label="NeuroTriage clinical imaging">
        <img src={brainPhoto.url} alt="Detailed anatomical brain model used in neurological education" className="auth-photo absolute inset-0 size-full object-cover" />
        <img src={clinicianPhoto.url} alt="Clinician securely reviewing patient information" className="auth-photo auth-photo-secondary absolute inset-0 size-full object-cover" />
        <div className="auth-scrim absolute inset-0" />
        <div className="relative z-10 flex min-h-screen flex-col justify-between p-9 lg:p-12">
          <div className="flex items-center gap-3">
            <BrandLogo className="size-10" />
            <p className="font-display text-xl font-semibold">NeuroTriage AI</p>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-6">
            <div className="min-w-0 max-w-md">
              <p className="font-display text-[1.7rem] leading-snug lg:text-[2rem]">Head CT stroke triage, reviewed by your radiology team.</p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Upload a scan, follow its review, and read your radiologist's notes in one private place.</p>
            </div>
            <button type="button" onClick={() => setPaused((v) => !v)} aria-pressed={paused}
              className="shrink-0 rounded-sm border border-border/80 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring motion-reduce:hidden">
              {paused ? "Play photos" : "Pause photos"}
            </button>
          </div>
        </div>
      </section>

      <main className="flex min-h-screen flex-col px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center gap-3">
          <BrandLogo className="size-9 md:hidden" />
          <p className="min-w-0 truncate font-display text-lg font-semibold md:hidden">NeuroTriage AI</p>
          <ThemeToggle className="ml-auto" />
        </div>
        <div className="flex flex-1 items-center">
          <div className="mx-auto w-full max-w-[400px] py-10">
            {sentTo ? (
              <div className="space-y-4">
                <h1 className="font-display text-3xl font-semibold">Confirm your email</h1>
                <p className="text-[15px] leading-relaxed text-muted-foreground">We sent a confirmation link to <span className="text-foreground">{sentTo}</span>. Open it, then sign in here.</p>
                <Button variant="secondary" className="h-11 w-full rounded-md text-[15px]" onClick={() => { setSentTo(""); setTab("signin"); }}>Back to sign in</Button>
              </div>
            ) : (
              <>
                <h1 className="font-display text-[2rem] leading-tight font-semibold">{tab === "signup" ? "Create your account" : tab === "staff" ? "Staff sign in" : "Sign in"}</h1>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                  {tab === "signup" ? "For patients. You will use this account to upload scans and read your reports."
                    : tab === "staff" ? "For radiology staff reviewing patient reports."
                    : "Use the email address you registered with."}
                </p>
                <Tabs value={tab} onValueChange={(value) => { setTab(value); setError(""); }} className="mt-8">
                  <TabsList className="mb-7 h-auto w-full justify-start gap-7 rounded-none border-b border-border bg-transparent p-0">
                    <TabsTrigger value="signin" className={tabClass}>Patient</TabsTrigger>
                    <TabsTrigger value="signup" className={tabClass}>Create account</TabsTrigger>
                    <TabsTrigger value="staff" className={tabClass}>Staff</TabsTrigger>
                  </TabsList>
                  <TabsContent value={tab} forceMount className="mt-0">
                    <form onSubmit={submit} className="space-y-5" noValidate>
                      <div className="space-y-2">
                        <Label htmlFor="email" className="text-sm font-medium">Email</Label>
                        <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="h-11 rounded-md text-[15px] md:text-[15px]" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="password" className="text-sm font-medium">Password</Label>
                        <Input id="password" type="password" autoComplete={tab !== "signup" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required className="h-11 rounded-md text-[15px] md:text-[15px]" />
                        {tab === "signup" && <p className="text-[13px] text-muted-foreground">At least 8 characters.</p>}
                      </div>
                      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                      <Button type="submit" className="h-11 w-full rounded-md text-[15px] font-semibold" disabled={busy}>
                        {busy && <Loader2 className="size-4 animate-spin" />}{tab === "signin" ? "Sign in" : tab === "staff" ? "Staff sign in" : "Create account"}
                      </Button>
                    </form>
                    {tab === "staff" && <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">Staff can review all patient reports and send private follow-up messages. Scans are uploaded from patient accounts only.</p>}
                    {tab === "signup" && <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">We will email you a link to confirm your address before you can sign in.</p>}
                  </TabsContent>
                </Tabs>
              </>
            )}
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">Clinical decision support. Every result must be confirmed by a qualified radiologist.</p>
      </main>
    </div>
  );
}
