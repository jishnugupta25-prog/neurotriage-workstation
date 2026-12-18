import { useEffect, useState } from "react";
import { useVisitStart } from "@/hooks/use-quote-start";
import { SIGN_IN_PHOTOS } from "@/lib/section-photos";

const SLIDE_MS = 6000;
const total = SIGN_IN_PHOTOS.length;

/** Sign-in photos that swipe sideways on their own; the first photo changes on every visit. */
export function AuthSlideshow() {
  const start = useVisitStart("nt-signin-photo-start", total);
  const [step, setStep] = useState(0);

  // No pause button, at the owner's request. Visitors who prefer reduced motion keep one still photo.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setStep((s) => s + 1), SLIDE_MS);
    return () => window.clearInterval(id);
  }, []);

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
    </>
  );
}
