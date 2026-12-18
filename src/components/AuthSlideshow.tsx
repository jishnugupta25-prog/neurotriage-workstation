import { useEffect, useState } from "react";
import { useVisitStart } from "@/hooks/use-quote-start";
import { SIGN_IN_PHOTOS } from "@/lib/section-photos";

const SLIDE_MS = 6000;
const total = SIGN_IN_PHOTOS.length;

/** Sign-in photos that swipe sideways on their own; the first photo changes on every visit. */
export function AuthSlideshow() {
  const start = useVisitStart("nt-signin-photo-start", total);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Decided after mount: visitors who prefer reduced motion keep the first photo until they press Play.
  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setStep((s) => s + 1), SLIDE_MS);
    return () => window.clearInterval(id);
  }, [playing]);

  const current = start === null ? null : (start + step) % total;
  const previous = current === null || step === 0 ? null : (current - 1 + total) % total;
  const upcoming = current === null ? null : (current + 1) % total;

  return (
    <>
      {SIGN_IN_PHOTOS.map((photo, i) => {
        if (i !== current && i !== previous && i !== upcoming) return null;
        const state = i === current ? (step === 0 ? "" : "auth-slide-in") : i === previous ? "auth-slide-out" : "invisible";
        return (
          <img key={photo.url} src={photo.url} alt={i === current ? photo.alt : ""} aria-hidden={i !== current}
            fetchPriority={i === current && step === 0 ? "high" : "low"} width={1280} height={720}
            className={`absolute inset-0 size-full object-cover ${state}`} />
        );
      })}
      <div className="auth-scrim absolute inset-0" />
      <button type="button" onClick={() => setPlaying((v) => !v)}
        className="absolute right-9 bottom-9 z-20 rounded-sm border border-border/80 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:right-12 lg:bottom-12">
        {playing ? "Pause photos" : "Play photos"}
      </button>
    </>
  );
}
