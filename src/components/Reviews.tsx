import { useEffect, useState } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/Panel";
import { NAME_MAX, REVIEW_MAX, reviewSchema, reviewerName } from "@/lib/reviews";

const reviewsQuery = queryOptions({
  queryKey: ["site_reviews"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("list_site_reviews");
    if (error) throw new Error("Reviews could not be loaded");
    return data ?? [];
  },
});

export function Stars({ value, className = "size-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`${className} ${n <= Math.round(value) ? "fill-star text-star" : "text-border"}`} />)}
    </span>
  );
}

function useReviews() {
  const { data = [] } = useQuery(reviewsQuery);
  const first = data[0];
  return { reviews: data, count: first?.review_count ?? 0, average: first?.average_rating ?? 0 };
}

/** Plain summary for the sign-in screen: average and the two latest reviews. Renders nothing until there is a review. */
export function ReviewsSummary() {
  const { reviews, count, average } = useReviews();
  if (!count) return null;
  return (
    <section aria-label="Patient reviews" className="mt-9 border-t border-border pt-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={average} />
        <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{Number(average).toFixed(1)}</span> out of 5 from {count} patient {count === 1 ? "review" : "reviews"}</p>
      </div>
      <ul className="mt-4 space-y-4">
        {reviews.slice(0, 2).map((r) => (
          <li key={r.id}>
            <p className="font-display text-[15px] leading-relaxed text-foreground">“{r.review}”</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{reviewerName(r.display_name)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReviewsPanel() {
  const qc = useQueryClient();
  const { reviews, count, average } = useReviews();
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? null)); }, []);
  const mine = useQuery({
    queryKey: ["my_site_review", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from("site_reviews").select("id,rating,review,display_name").eq("user_id", uid!).maybeSingle();
      if (error) throw new Error("Your review could not be loaded");
      return data;
    },
  });
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [displayName, setDisplayName] = useState("");
  useEffect(() => {
    if (mine.data) { setRating(mine.data.rating); setReview(mine.data.review); setDisplayName(mine.data.display_name ?? ""); }
  }, [mine.data]);

  const refresh = () => { void qc.invalidateQueries({ queryKey: reviewsQuery.queryKey }); void qc.invalidateQueries({ queryKey: ["my_site_review"] }); };
  const save = useMutation({
    mutationFn: async () => {
      const parsed = reviewSchema.safeParse({ rating, review, displayName });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check your review");
      const userId = uid ?? (await supabase.auth.getSession()).data.session?.user.id;
      if (!userId) throw new Error("Sign in again to post a review");
      const { error } = await supabase.from("site_reviews").upsert(
        { user_id: userId, rating: parsed.data.rating, review: parsed.data.review, display_name: parsed.data.displayName || null },
        { onConflict: "user_id" });
      if (error) throw new Error("Your review could not be saved");
    },
    onSuccess: () => { refresh(); toast.success("Thank you. Your review is now visible to other patients."); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async () => {
      if (!mine.data) return;
      const { error } = await supabase.from("site_reviews").delete().eq("id", mine.data.id);
      if (error) throw new Error("Your review could not be removed");
    },
    onSuccess: () => { setRating(0); setReview(""); setDisplayName(""); refresh(); toast.success("Your review was removed"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <Panel title={mine.data ? "Your Review" : "Rate This Portal"} icon={<Star className="size-4" />}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div role="radiogroup" aria-label="Star rating" className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? "star" : "stars"}`} onClick={() => setRating(n)}
                className="rounded-md p-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
                <Star className={`size-7 ${n <= rating ? "fill-star text-star" : "text-muted-foreground"}`} />
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-text">Your review</Label>
            <Textarea id="review-text" value={review} maxLength={REVIEW_MAX} rows={4} onChange={(e) => setReview(e.target.value)} placeholder="How was your experience with the portal?" />
            <p className="text-right font-mono text-[11px] text-muted-foreground">{review.length}/{REVIEW_MAX}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-name">Name to show (optional)</Label>
            <Input id="review-name" value={displayName} maxLength={NAME_MAX} onChange={(e) => setDisplayName(e.target.value)} placeholder="Shown as “Verified patient” if left empty" />
          </div>
          <p className="text-xs text-muted-foreground">Reviews are public: other patients and visitors on the sign-in screen can read them. Please do not include medical details.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending}>{mine.data ? "Update review" : "Post review"}</Button>
            {mine.data && <Button type="button" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove my review</Button>}
          </div>
        </form>
      </Panel>
      <Panel title="What Patients Say" icon={<Star className="size-4" />}>
        {count === 0 ? <p className="text-sm text-muted-foreground">No reviews yet. Be the first to share your experience.</p> : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-3">
              <Stars value={average} className="size-5" />
              <p className="text-sm text-muted-foreground"><span className="font-mono font-semibold text-foreground" data-testid="review-average">{Number(average).toFixed(1)}</span> out of 5 · <span className="font-mono" data-testid="review-count">{count}</span> {count === 1 ? "review" : "reviews"}</p>
            </div>
            <ul className="space-y-3">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-md border border-border bg-muted/40 p-3">
                  <Stars value={r.rating} />
                  <p className="mt-1.5 text-sm leading-relaxed break-words">{r.review}</p>
                  <p className="mt-1.5 text-xs text-muted-foreground">{reviewerName(r.display_name)} · <time dateTime={r.created_at} className="font-mono">{new Date(r.created_at).toLocaleDateString()}</time></p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
}
