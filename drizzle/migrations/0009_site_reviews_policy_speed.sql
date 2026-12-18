ALTER POLICY "Patients read own review, staff read all" ON public.site_reviews
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'staff')));
ALTER POLICY "Patients add own review" ON public.site_reviews
  WITH CHECK (user_id = (select auth.uid()) AND NOT (select public.has_role((select auth.uid()), 'staff')));
ALTER POLICY "Patients edit own review" ON public.site_reviews
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
ALTER POLICY "Patients remove own review" ON public.site_reviews
  USING (user_id = (select auth.uid()));