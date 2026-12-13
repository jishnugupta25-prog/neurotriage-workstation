import type React from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Activity, Loader2, LockKeyhole, ScanLine, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandLogo } from "@/components/BrandLogo";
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

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[minmax(0,1.12fr)_minmax(430px,0.88fr)]">
      <section className="auth-visual relative hidden min-h-screen overflow-hidden md:block" aria-label="NeuroTriage clinical imaging">
        <img src={brainPhoto.url} alt="Detailed anatomical brain model used in neurological education" className="auth-photo absolute inset-0 size-full object-cover" />
        <img src={clinicianPhoto.url} alt="Clinician securely reviewing patient information" className="auth-photo auth-photo-secondary absolute inset-0 size-full object-cover" />
        <div className="auth-scrim absolute inset-0" />
        <div className="relative z-10 flex min-h-screen flex-col justify-between p-10 xl:p-14">
          <div className="flex items-center gap-4">
            <BrandLogo className="size-16 shadow-2xl shadow-primary/20" />
            <div>
              <p className="text-xl font-semibold tracking-tight">NeuroTriage AI</p>
              <p className="font-mono text-[11px] tracking-[0.2em] text-primary uppercase">Clinical intelligence</p>
            </div>
          </div>
          <div className="max-w-xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/35 bg-background/55 px-3 py-1.5 text-xs text-primary backdrop-blur-md">
              <ShieldCheck className="size-4" /> Secure, role-based clinical access
            </div>
            <h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">Every second matters.<br />Every insight stays clear.</h2>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground">A focused head CT workspace connecting rapid AI-assisted triage with careful clinician review and private patient guidance.</p>
            <div className="mt-8 grid max-w-lg grid-cols-3 gap-3">
              {[
                { icon: ScanLine, label: "CT analysis" },
                { icon: Activity, label: "Rapid triage" },
                { icon: LockKeyhole, label: "Private reports" },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="rounded-lg border border-border/70 bg-background/55 p-3 backdrop-blur-md">
                  <Icon className="mb-2 size-5 text-primary" />
                  <p className="text-xs font-medium">{label}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Clinical decision support · Qualified radiologist confirmation required</p>
        </div>
      </section>

      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-7 flex flex-col items-center gap-3 text-center md:hidden">
            <BrandLogo className="size-20 shadow-xl shadow-primary/15" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">NeuroTriage AI</h1>
              <p className="mt-1 text-sm text-muted-foreground">Head CT Stroke Detection Workstation</p>
            </div>
          </div>
          <div className="mb-6 hidden md:block">
            <p className="mb-2 font-mono text-xs tracking-[0.18em] text-primary uppercase">Welcome to NeuroTriage</p>
            <h1 className="text-3xl font-semibold tracking-tight">Your clinical workspace</h1>
            <p className="mt-2 text-sm text-muted-foreground">Sign in to your portal or create a private patient account.</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-6 shadow-xl shadow-background/20 sm:p-7">
            {sentTo ? (
              <div className="space-y-3 text-center">
                <h2 className="text-lg font-semibold">Confirm your email</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">We sent a confirmation link to <span className="text-foreground">{sentTo}</span>. Open it, then sign in here.</p>
                <Button variant="secondary" className="w-full" onClick={() => { setSentTo(""); setTab("signin"); }}>Back to sign in</Button>
              </div>
            ) : (
              <Tabs value={tab} onValueChange={(value) => { setTab(value); setError(""); }}>
                <TabsList className="mb-5 grid w-full grid-cols-3 gap-1">
                  <TabsTrigger value="signin">Patient</TabsTrigger>
                  <TabsTrigger value="signup">Create account</TabsTrigger>
                  <TabsTrigger value="staff">Staff</TabsTrigger>
                </TabsList>
                <TabsContent value={tab} forceMount>
                  {tab === "staff" && <p className="mb-4 rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">Authorized staff can review all patient reports and send private follow-up messages. Scan upload is available only in patient accounts.</p>}
                  <form onSubmit={submit} className="space-y-4" noValidate>
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password</Label>
                      <Input id="password" type="password" autoComplete={tab !== "signup" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required />
                      {tab === "signup" && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
                    </div>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    <Button type="submit" className="w-full" disabled={busy}>
                      {busy && <Loader2 className="size-4 animate-spin" />}{tab === "signin" ? "Sign in" : tab === "staff" ? "Staff sign in" : "Create account"}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
            )}
          </div>
          <p className="mt-5 text-center text-xs text-muted-foreground">For clinical decision support. Authorized personnel only.</p>
        </div>
      </main>
    </div>
  );
}
