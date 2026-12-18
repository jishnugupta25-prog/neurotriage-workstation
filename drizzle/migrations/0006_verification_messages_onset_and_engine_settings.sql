ALTER TABLE public.prediction_logs
  ADD COLUMN symptom_onset_at timestamptz,
  ADD COLUMN verified_at timestamptz;

ALTER TABLE public.staff_messages
  ADD COLUMN kind text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'verification')),
  ADD COLUMN verified_label text;

CREATE OR REPLACE FUNCTION public.stamp_case_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.clinician_verified_label IS NOT NULL
     AND (NEW.clinician_verified_label IS DISTINCT FROM OLD.clinician_verified_label
          OR NEW.clinician_notes IS DISTINCT FROM OLD.clinician_notes) THEN
    NEW.verified_at := now();
  ELSE
    NEW.verified_at := OLD.verified_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER prediction_logs_stamp_verification
BEFORE UPDATE ON public.prediction_logs
FOR EACH ROW EXECUTE FUNCTION public.stamp_case_verification();

CREATE OR REPLACE FUNCTION public.notify_patient_of_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.clinician_verified_label IS NOT NULL
     AND NEW.user_id IS NOT NULL
     AND (select auth.uid()) IS NOT NULL
     AND (NEW.clinician_verified_label IS DISTINCT FROM OLD.clinician_verified_label
          OR NEW.clinician_notes IS DISTINCT FROM OLD.clinician_notes) THEN
    INSERT INTO public.staff_messages (case_id, patient_user_id, staff_user_id, message, kind, verified_label)
    VALUES (
      NEW.id, NEW.user_id, (select auth.uid()),
      left(coalesce(nullif(btrim(NEW.clinician_notes), ''), 'Your report has been reviewed by a radiologist. No additional notes were recorded.'), 2000),
      'verification', NEW.clinician_verified_label
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER prediction_logs_notify_verification
AFTER UPDATE ON public.prediction_logs
FOR EACH ROW EXECUTE FUNCTION public.notify_patient_of_verification();

CREATE TABLE public.app_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  inference_mode text NOT NULL DEFAULT 'sim' CHECK (inference_mode IN ('sim', 'live')),
  api_url text NOT NULL DEFAULT 'http://localhost:8000/api/v1' CHECK (char_length(api_url) BETWEEN 1 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read engine setting" ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff change engine setting" ON public.app_settings FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'staff')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'staff')));
INSERT INTO public.app_settings DEFAULT VALUES;