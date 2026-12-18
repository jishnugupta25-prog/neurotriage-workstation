import type { Quote } from "@/lib/quotes";

type Asset = { url: string };

/** A photo and a health quote shown at the top of each patient section. */
export function SectionBanner({ image, alt, quote }: { image: Asset; alt: string; quote: Quote | null }) {
  return (
    <figure className="mb-3 grid grid-cols-1 overflow-hidden rounded-md border border-border bg-card sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
      <img src={image.url} alt={alt} width={1280} height={720} className="aspect-[16/9] w-full object-cover" />
      <figcaption className="flex min-h-24 min-w-0 flex-col justify-center gap-1.5 p-4">
        {quote && <>
          <blockquote className="font-display text-base leading-snug text-quote italic">“{quote.text}”</blockquote>
          <p className="text-xs text-muted-foreground">{quote.author}</p>
        </>}
      </figcaption>
    </figure>
  );
}
