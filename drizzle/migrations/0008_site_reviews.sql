CREATE TABLE public.site_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review text NOT NULL CHECK (char_length(btrim(review)) BETWEEN 10 AND 500),
  display_name text CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX site_reviews_created_at_idx ON public.site_reviews (created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_reviews TO authenticated;
GRANT ALL ON public.site_reviews TO service_role;
ALTER TABLE public.site_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Patients read own review, staff read all" ON public.site_reviews FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'staff'));
CREATE POLICY "Patients add own review" ON public.site_reviews FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND NOT public.has_role(auth.uid(), 'staff'));
CREATE POLICY "Patients edit own review" ON public.site_reviews FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Patients remove own review" ON public.site_reviews FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE FUNCTION public.touch_site_review() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER site_reviews_touch BEFORE UPDATE ON public.site_reviews FOR EACH ROW EXECUTE FUNCTION public.touch_site_review();

-- Public list for the sign-in screen and other patients: never exposes who wrote a review.
CREATE FUNCTION public.list_site_reviews()
RETURNS TABLE (id uuid, rating smallint, review text, display_name text, created_at timestamptz, review_count bigint, average_rating numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.rating, r.review, r.display_name, r.created_at,
         count(*) OVER (), round(avg(r.rating) OVER (), 1)
  FROM public.site_reviews r
  ORDER BY r.created_at DESC, r.id
  LIMIT 50
$$;
REVOKE ALL ON FUNCTION public.list_site_reviews() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_site_reviews() TO anon, authenticated, service_role;