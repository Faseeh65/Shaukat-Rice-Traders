-- Only project operators can grant access. A new Auth account starts without privileges.
CREATE TABLE rice.admin_user (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE rice.admin_user ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rice.admin_user FROM PUBLIC, anon, authenticated;
GRANT SELECT ON rice.admin_user TO authenticated;
CREATE POLICY check_own_access ON rice.admin_user FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.rice_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM rice.admin_user WHERE user_id = auth.uid() AND enabled
  )
$$;
REVOKE ALL ON FUNCTION public.rice_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rice_is_admin() TO authenticated;
NOTIFY pgrst, 'reload schema';
