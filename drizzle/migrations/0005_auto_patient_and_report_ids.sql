CREATE OR REPLACE FUNCTION public.patient_code(_user_id uuid)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT 'NT-PT-' || upper(substr(replace(_user_id::text, '-', ''), 1, 10));
$$;

ALTER TABLE public.prediction_logs ADD COLUMN report_id text;
ALTER TABLE public.prediction_logs ALTER COLUMN patient_id SET DEFAULT '';

UPDATE public.prediction_logs SET report_id = 'NT-RPT-' || lpad(case_number::text, 6, '0') WHERE report_id IS NULL;
UPDATE public.prediction_logs SET patient_id = public.patient_code(user_id) WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX prediction_logs_report_id_key ON public.prediction_logs (report_id);

CREATE OR REPLACE FUNCTION public.assign_case_identifiers()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.report_id := 'NT-RPT-' || lpad(NEW.case_number::text, 6, '0');
  IF NEW.user_id IS NOT NULL THEN
    NEW.patient_id := public.patient_code(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER prediction_logs_assign_identifiers
BEFORE INSERT ON public.prediction_logs
FOR EACH ROW EXECUTE FUNCTION public.assign_case_identifiers();

CREATE VIEW public.patient_report_summary WITH (security_invoker = true) AS
SELECT patient_id, user_id, count(*)::int AS report_count, max(created_at) AS last_report_at,
       count(*) FILTER (WHERE triage_priority = 'STAT / CRITICAL')::int AS critical_count
FROM public.prediction_logs
GROUP BY patient_id, user_id;

GRANT SELECT ON public.patient_report_summary TO authenticated;
GRANT ALL ON public.patient_report_summary TO service_role;