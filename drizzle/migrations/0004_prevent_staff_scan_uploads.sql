DROP POLICY "Users add own cases" ON public.prediction_logs;

CREATE POLICY "Patients add own cases"
ON public.prediction_logs FOR INSERT TO authenticated
WITH CHECK (
  user_id = (select auth.uid())
  AND NOT (select public.has_role((select auth.uid()), 'staff'))
);