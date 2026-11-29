-- =============================================================================
-- Phase 2 · Explicit service_role privileges
--
-- Current Supabase projects no longer grant table or function access to the API
-- roles by default (new tables get only TRUNCATE/REFERENCES/TRIGGER). Our earlier
-- migrations granted `authenticated` and `anon` exactly what they need; this one
-- does the same for `service_role`, the server-only key used for trusted
-- platform operations. service_role bypasses RLS but still needs privileges.
--
-- Audit logs stay append-only for service_role too: SELECT only, and the
-- immutability trigger rejects UPDATE/DELETE/TRUNCATE regardless of grants.
-- =============================================================================

grant select, insert, update, delete on
  public.permission_catalog, public.profiles, public.businesses, public.business_roles,
  public.departments, public.memberships, public.business_settings, public.invitations,
  public.platform_admins
  to service_role;

revoke all on public.audit_logs from service_role;
grant select on public.audit_logs to service_role;

grant execute on function
  public.create_business(text, text, text, text),
  public.create_invitation(uuid, text, uuid, uuid),
  public.revoke_invitation(uuid),
  public.get_invitation(text),
  public.accept_invitation(text)
  to service_role;

-- anon and authenticated never get TRUNCATE (project defaults grant it to them).
revoke truncate on all tables in schema public from anon, authenticated;
