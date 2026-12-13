CREATE TABLE public.staff_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.prediction_logs(id) ON DELETE RESTRICT,
  patient_user_id uuid NOT NULL,
  staff_user_id uuid NOT NULL,
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.staff_messages TO authenticated;
GRANT ALL ON public.staff_messages TO service_role;

ALTER TABLE public.staff_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX staff_messages_patient_created_idx ON public.staff_messages (patient_user_id, created_at DESC);
CREATE INDEX staff_messages_case_created_idx ON public.staff_messages (case_id, created_at DESC);

CREATE POLICY "Patient recipient or staff read messages"
ON public.staff_messages FOR SELECT TO authenticated
USING (patient_user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'staff')));

CREATE POLICY "Staff send messages to report owner"
ON public.staff_messages FOR INSERT TO authenticated
WITH CHECK (
  staff_user_id = (select auth.uid())
  AND (select public.has_role((select auth.uid()), 'staff'))
  AND EXISTS (
    SELECT 1 FROM public.prediction_logs
    WHERE id = case_id AND user_id = patient_user_id
  )
);