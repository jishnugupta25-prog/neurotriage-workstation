import type React from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Brain, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="grid size-12 place-items-center rounded-lg bg-primary/15 text-primary"><Brain className="size-6" /></div>
          <h1 className="text-2xl font-semibold tracking-tight">NeuroTriage AI</h1>
          <p className="text-sm text-muted-foreground">Head CT Stroke Detection Workstation</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-6">
          {sentTo ? (
            <div className="space-y-3 text-center">
              <h2 className="text-lg font-semibold">Confirm your email</h2>
              <p className="text-sm text-muted-foreground">We sent a confirmation link to <span className="text-foreground">{sentTo}</span>. Open it, then sign in here.</p>
              <Button variant="secondary" className="w-full" onClick={() => { setSentTo(""); setTab("signin"); }}>Back to sign in</Button>
            </div>
          ) : (
            <Tabs value={tab} onValueChange={(v) => { setTab(v); setError(""); }}>
              <TabsList className="mb-4 grid w-full grid-cols-3">
                <TabsTrigger value="signin">Patient sign in</TabsTrigger>
                <TabsTrigger value="signup">Create account</TabsTrigger>
                <TabsTrigger value="staff">Staff</TabsTrigger>
              </TabsList>
              <TabsContent value={tab} forceMount>
                {tab === "staff" && <p className="mb-3 text-xs text-muted-foreground">Staff sign in gives access to every patient's scans, reports and the diagnostic audit log.</p>}
                <form onSubmit={submit} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <Input id="password" type="password" autoComplete={tab !== "signup" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} required />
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
        <p className="mt-4 text-center text-xs text-muted-foreground">For clinical decision support. Authorized personnel only.</p>
      </div>
    </div>
  );
}
