CREATE TABLE public.prediction_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number serial,
  patient_id text NOT NULL,
  filename text NOT NULL,
  predicted_class text NOT NULL CHECK (predicted_class IN ('Normal','Ischemic Stroke','Hemorrhagic Stroke')),
  confidence float8 NOT NULL,
  uncertainty_std float8 NOT NULL,
  triage_priority text NOT NULL CHECK (triage_priority IN ('STAT / CRITICAL','URGENT','ROUTINE')),
  probabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  dicom_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  original_b64 text NOT NULL DEFAULT '',
  gradcam_b64 text NOT NULL DEFAULT '',
  needs_manual_review boolean NOT NULL DEFAULT false,
  clinician_verified_label text,
  clinician_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX prediction_logs_created_at_idx ON public.prediction_logs (created_at DESC);
CREATE INDEX prediction_logs_patient_idx ON public.prediction_logs (patient_id);
GRANT SELECT, INSERT, UPDATE ON public.prediction_logs TO anon, authenticated;
GRANT USAGE ON SEQUENCE public.prediction_logs_case_number_seq TO anon, authenticated;
GRANT ALL ON public.prediction_logs TO service_role;
ALTER TABLE public.prediction_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read logs" ON public.prediction_logs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can add logs" ON public.prediction_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can verify logs" ON public.prediction_logs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
INSERT INTO public.prediction_logs (patient_id, filename, predicted_class, confidence, uncertainty_std, triage_priority, probabilities, dicom_meta, needs_manual_review, clinician_verified_label, clinician_notes, created_at) VALUES
('BWU-2026-071','sample_hemorrhage_axial.dcm','Hemorrhagic Stroke',0.934,0.041,'STAT / CRITICAL','{"Hemorrhagic Stroke":0.934,"Ischemic Stroke":0.041,"Normal":0.025}','{"study_date":"2026-12-11","slice_thickness":"5.0 mm","modality":"CT","seed":"hemorrhage"}',false,'Hemorrhagic Stroke','Right basal ganglia hyperdensity ~18 mL. Neurosurgery notified.', now() - interval '1 day'),
('BWU-2026-079','sample_ischemic_axial.dcm','Ischemic Stroke',0.662,0.138,'URGENT','{"Hemorrhagic Stroke":0.071,"Ischemic Stroke":0.662,"Normal":0.267}','{"study_date":"2026-12-12","slice_thickness":"5.0 mm","modality":"CT","seed":"ischemic"}',true,NULL,NULL, now() - interval '3 hours');