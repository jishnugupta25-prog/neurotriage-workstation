import type React from "react";

export function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-border bg-card p-3">
      <h2 className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{icon}{title}</h2>
      {children}
    </section>
  );
}
