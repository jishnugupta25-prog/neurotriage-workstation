DROP POLICY "Signed-in users read engine setting" ON public.app_settings;

CREATE POLICY "Staff read engine setting" ON public.app_settings FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'staff')));

CREATE OR REPLACE FUNCTION public.inference_engine()
RETURNS TABLE (inference_mode text, api_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.inference_mode,
         CASE WHEN s.inference_mode = 'live' THEN s.api_url END
  FROM public.app_settings s
  WHERE (select auth.uid()) IS NOT NULL
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.inference_engine() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.inference_engine() TO authenticated, service_role;