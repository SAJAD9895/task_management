-- =============================================================================
-- Phase 2 · Append-only audit log
--
-- Security-relevant changes (business profile, roles, departments, memberships,
-- settings, invitations) are recorded automatically by triggers with actor,
-- before/after data and the request correlation id. Later phases attach the
-- same trigger to their own tables.
--
-- Immutability: clients get SELECT only (with audit.view), and a trigger
-- rejects UPDATE/DELETE for everyone, including the service role.
-- =============================================================================

create table public.audit_logs (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete restrict,
  actor_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  created_at timestamptz not null default now()
);

create index audit_logs_business_time_idx on public.audit_logs (business_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create function private.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Audit logs are append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_immutable();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.audit_logs_immutable();

-- Generic row-change recorder. Secrets are stripped before storage.
create function private.record_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_row jsonb;
  v_business uuid;
  v_request_id text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_before := to_jsonb(old) - 'token_hash';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_after := to_jsonb(new) - 'token_hash';
  end if;

  -- Ignore no-op updates (e.g. only updated_at touched).
  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return new;
  end if;

  v_row := coalesce(v_after, v_before);
  v_business := case
    when tg_table_name = 'businesses' then (v_row ->> 'id')::uuid
    else (v_row ->> 'business_id')::uuid
  end;

  begin
    v_request_id := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-request-id';
  exception when others then
    v_request_id := null;
  end;

  insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, before_data, after_data, request_id)
  values (
    v_business,
    (select auth.uid()),
    lower(tg_op),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    v_before,
    v_after,
    left(v_request_id, 100)
  );

  return coalesce(new, old);
end;
$$;

revoke execute on function private.record_audit() from public;
revoke execute on function private.audit_logs_immutable() from public;

create trigger businesses_audit after insert or update on public.businesses
  for each row execute function private.record_audit();
create trigger business_roles_audit after insert or update or delete on public.business_roles
  for each row execute function private.record_audit();
create trigger departments_audit after insert or update or delete on public.departments
  for each row execute function private.record_audit();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function private.record_audit();
create trigger business_settings_audit after insert or update or delete on public.business_settings
  for each row execute function private.record_audit();
create trigger invitations_audit after insert or update on public.invitations
  for each row execute function private.record_audit();

-- Privileges + RLS: read-only, and only with audit.view.
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;
alter table public.audit_logs enable row level security;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (business_id is not null and private.has_permission(business_id, 'audit.view'));
