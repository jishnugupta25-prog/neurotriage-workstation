CREATE TYPE public.app_role AS ENUM ('staff', 'patient');
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

ALTER TABLE public.prediction_logs ADD COLUMN user_id uuid DEFAULT auth.uid();
CREATE INDEX prediction_logs_user_created_idx ON public.prediction_logs (user_id, created_at DESC);

DROP POLICY "Signed-in users read logs" ON public.prediction_logs;
DROP POLICY "Signed-in users add logs" ON public.prediction_logs;
DROP POLICY "Signed-in users verify logs" ON public.prediction_logs;
CREATE POLICY "Own cases or staff read" ON public.prediction_logs FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'staff')));
CREATE POLICY "Users add own cases" ON public.prediction_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Staff verify cases" ON public.prediction_logs FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'staff')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'staff')));

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;