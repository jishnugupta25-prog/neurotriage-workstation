DROP POLICY "Anyone can read logs" ON public.prediction_logs;
DROP POLICY "Anyone can add logs" ON public.prediction_logs;
DROP POLICY "Anyone can verify logs" ON public.prediction_logs;
REVOKE ALL ON public.prediction_logs FROM anon;
REVOKE ALL ON SEQUENCE public.prediction_logs_case_number_seq FROM anon;
CREATE POLICY "Signed-in users read logs" ON public.prediction_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed-in users add logs" ON public.prediction_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Signed-in users verify logs" ON public.prediction_logs FOR UPDATE TO authenticated USING (true) WITH CHECK (true);