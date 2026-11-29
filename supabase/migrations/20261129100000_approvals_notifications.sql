-- =============================================================================
-- Phase 7 (core) · Notifications, security events and the approval engine
--
-- Built before the business modules because expenses, stock adjustments,
-- daily closings and task sign-off all route through it.
--
-- Engine contract for modules:
--   private.start_approval(business, entity_type, entity_id, title, amount, requester)
--     → approval_request id, or NULL when no rule applies (caller proceeds directly).
--   When a request is decided the engine calls
--     private.approval_hook_<entity_type>(request_id uuid, decision text)
--   if that function exists. decision ∈ approved | rejected | changes_requested | cancelled.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Shared helpers
-- -----------------------------------------------------------------------------
create function private.require_permission(p_business_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not private.has_permission(p_business_id, p_permission) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
end;
$$;

create function private.require_member(p_business_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not private.is_business_member(p_business_id) then
    raise exception 'You are not a member of this business' using errcode = '42501';
  end if;
end;
$$;

-- Parse a money string (e.g. '1250.50') into NUMERIC(18,2). Never via float.
create function private.parse_money(p_value text, p_label text default 'Amount')
returns numeric(18, 2)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_value, ''));
begin
  if v !~ '^-?\d{1,16}(\.\d{1,2})?$' then
    raise exception '% must be a number with at most 2 decimal places', p_label using errcode = '22023';
  end if;
  return v::numeric(18, 2);
end;
$$;

create function private.parse_quantity(p_value text, p_label text default 'Quantity')
returns numeric(18, 3)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_value, ''));
begin
  if v !~ '^-?\d{1,15}(\.\d{1,3})?$' then
    raise exception '% must be a number with at most 3 decimal places', p_label using errcode = '22023';
  end if;
  return v::numeric(18, 3);
end;
$$;

-- Active members of a business holding a role key (for routing notifications).
create function private.members_with_role(p_business_id uuid, p_role_key text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
  from public.memberships m
  join public.business_roles r on r.id = m.role_id
  where m.business_id = p_business_id and m.status = 'active' and r.key = p_role_key;
$$;

create function private.members_with_permission(p_business_id uuid, p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
  from public.memberships m
  join public.business_roles r on r.id = m.role_id
  where m.business_id = p_business_id and m.status = 'active'
    and (r.key = 'owner' or p_permission = any (r.permissions));
$$;

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type ~ '^[a-z_.]{2,60}$'),
  title text not null check (char_length(title) <= 200),
  message text not null default '' check (char_length(message) <= 1000),
  link text check (link is null or link ~ '^/[^/]'),
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, business_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id, business_id) where read_at is null;
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  notification_type text not null check (notification_type ~ '^[a-z_.]{2,60}$'),
  enabled boolean not null default true,
  unique (user_id, notification_type)
);

create function private.notify(
  p_business_id uuid,
  p_user_id uuid,
  p_type text,
  p_title text,
  p_message text default '',
  p_link text default null,
  p_dedupe_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    return;
  end if;
  if exists (
    select 1 from public.notification_preferences
    where user_id = p_user_id and notification_type = p_type and not enabled
  ) then
    return;
  end if;
  insert into public.notifications (business_id, user_id, type, title, message, link, dedupe_key)
  values (p_business_id, p_user_id, p_type, left(p_title, 200), left(coalesce(p_message, ''), 1000), p_link, p_dedupe_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
end;
$$;

create function public.mark_notifications_read(p_business_id uuid, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_member(p_business_id);
  update public.notifications
  set read_at = now()
  where user_id = (select auth.uid())
    and business_id = p_business_id
    and read_at is null
    and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Security events: refused privileged actions, for the fraud/anomaly rules.
-- Append-only, recorded by SECURITY DEFINER functions only.
-- -----------------------------------------------------------------------------
create table public.security_events (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete restrict,
  user_id uuid,
  event_type text not null check (event_type ~ '^[a-z_.]{2,60}$'),
  entity_type text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index security_events_business_idx on public.security_events (business_id, created_at desc);
create index security_events_user_idx on public.security_events (user_id, event_type, created_at desc);

create trigger security_events_immutable
  before update or delete on public.security_events
  for each row execute function private.audit_logs_immutable();

create function private.record_security_event(
  p_business_id uuid, p_event_type text, p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.security_events (business_id, user_id, event_type, entity_type, entity_id, details)
  values (p_business_id, (select auth.uid()), p_event_type, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- -----------------------------------------------------------------------------
-- Approval engine
-- -----------------------------------------------------------------------------
create type public.approval_status as enum ('pending', 'approved', 'rejected', 'changes_requested', 'cancelled');
create type public.approval_step_status as enum ('waiting', 'pending', 'approved', 'rejected', 'changes_requested', 'skipped');

create table public.approval_rules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  entity_type text not null check (entity_type in (
    'expense', 'income', 'transfer', 'daily_closing', 'stock_adjustment', 'task_completion'
  )),
  min_amount numeric(18, 2) not null default 0 check (min_amount >= 0),
  max_amount numeric(18, 2) check (max_amount is null or max_amount > min_amount),
  steps text[] not null check (cardinality(steps) between 1 and 5),
  separation_of_duties boolean not null default true,
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index approval_rules_lookup_idx on public.approval_rules (business_id, entity_type) where is_active;

create trigger approval_rules_touch_updated_at
  before update on public.approval_rules
  for each row execute function private.touch_updated_at();

-- Steps must name roles that exist in the business (owner/manager/… or custom keys).
create function private.validate_approval_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.steps) s(key)
    where not exists (select 1 from public.business_roles r where r.business_id = new.business_id and r.key = s.key)
  ) then
    raise exception 'Approval steps must refer to roles in this business' using errcode = '22023';
  end if;
  new.name := btrim(new.name);
  return new;
end;
$$;

create trigger approval_rules_validate
  before insert or update on public.approval_rules
  for each row execute function private.validate_approval_rule();

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  amount numeric(18, 2),
  rule_id uuid references public.approval_rules (id) on delete set null,
  separation_of_duties boolean not null default true,
  requested_by uuid not null references auth.users (id) on delete restrict,
  status public.approval_status not null default 'pending',
  current_step integer not null default 1,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (business_id, id)
);

create unique index approval_requests_one_pending
  on public.approval_requests (entity_type, entity_id) where status = 'pending';
create index approval_requests_business_idx on public.approval_requests (business_id, status, created_at desc);
create index approval_requests_requester_idx on public.approval_requests (requested_by, created_at desc);

create table public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  approval_id uuid not null,
  step_number integer not null check (step_number between 1 and 5),
  approver_role text not null,
  approver_user_id uuid references auth.users (id) on delete set null,
  status public.approval_step_status not null default 'waiting',
  acted_at timestamptz,
  unique (approval_id, step_number),
  foreign key (business_id, approval_id) references public.approval_requests (business_id, id) on delete cascade
);

create table public.approval_actions (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  approval_id uuid not null,
  action_by uuid references auth.users (id) on delete set null,
  action text not null check (action in ('submitted', 'approved', 'rejected', 'changes_requested', 'cancelled', 'auto_approved')),
  step_number integer,
  comments text check (comments is null or char_length(comments) <= 2000),
  created_at timestamptz not null default now(),
  foreign key (business_id, approval_id) references public.approval_requests (business_id, id) on delete cascade
);

create index approval_actions_request_idx on public.approval_actions (approval_id, created_at);

create trigger approval_actions_immutable
  before update or delete on public.approval_actions
  for each row execute function private.audit_logs_immutable();

-- Pick the most specific active rule for an entity type and amount.
create function private.match_approval_rule(p_business_id uuid, p_entity_type text, p_amount numeric)
returns public.approval_rules
language sql
stable
security definer
set search_path = ''
as $$
  select r.*
  from public.approval_rules r
  where r.business_id = p_business_id
    and r.entity_type = p_entity_type
    and r.is_active
    and coalesce(p_amount, 0) >= r.min_amount
    and (r.max_amount is null or coalesce(p_amount, 0) < r.max_amount)
  order by r.min_amount desc, cardinality(r.steps) desc, r.created_at
  limit 1;
$$;

create function private.notify_step_approvers(p_request public.approval_requests)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_user uuid;
begin
  select approver_role into v_role from public.approval_steps
  where approval_id = p_request.id and step_number = p_request.current_step;
  for v_user in select private.members_with_role(p_request.business_id, v_role) loop
    if v_user <> p_request.requested_by or not p_request.separation_of_duties then
      perform private.notify(
        p_request.business_id, v_user, 'approval.pending',
        'Approval needed: ' || p_request.title,
        'Waiting for your decision (step ' || p_request.current_step || ').',
        '/approvals/' || p_request.id,
        'approval:' || p_request.id || ':' || p_request.current_step
      );
    end if;
  end loop;
end;
$$;

create function private.start_approval(
  p_business_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_title text,
  p_amount numeric,
  p_requested_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.approval_rules;
  v_request public.approval_requests;
  i integer;
begin
  v_rule := private.match_approval_rule(p_business_id, p_entity_type, p_amount);
  if v_rule.id is null then
    return null; -- no approval required
  end if;

  insert into public.approval_requests (business_id, entity_type, entity_id, title, amount, rule_id, separation_of_duties, requested_by)
  values (p_business_id, p_entity_type, p_entity_id, left(p_title, 200), p_amount, v_rule.id, v_rule.separation_of_duties, p_requested_by)
  returning * into v_request;

  for i in 1 .. cardinality(v_rule.steps) loop
    insert into public.approval_steps (business_id, approval_id, step_number, approver_role, status)
    values (p_business_id, v_request.id, i, v_rule.steps[i], case when i = 1 then 'pending' else 'waiting' end::public.approval_step_status);
  end loop;

  insert into public.approval_actions (business_id, approval_id, action_by, action, step_number)
  values (p_business_id, v_request.id, p_requested_by, 'submitted', null);

  perform private.notify_step_approvers(v_request);
  return v_request.id;
end;
$$;

-- Calls private.approval_hook_<entity_type>(request, decision) when a module defines it.
create function private.dispatch_approval_hook(p_request_id uuid, p_entity_type text, p_decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_entity_type !~ '^[a-z_]+$' then
    raise exception 'Invalid entity type';
  end if;
  if exists (
    select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'approval_hook_' || p_entity_type
  ) then
    execute format('select private.%I($1, $2)', 'approval_hook_' || p_entity_type) using p_request_id, p_decision;
  end if;
end;
$$;

-- Approve / reject / request changes. Authorization failures are recorded as
-- security events and returned (not raised) so the record survives.
create function public.act_on_approval(p_request_id uuid, p_action text, p_comment text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_request public.approval_requests;
  v_step public.approval_steps;
  v_role_key text;
  v_is_owner boolean;
  v_total integer;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_refusal text;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_action not in ('approve', 'reject', 'request_changes') then
    raise exception 'Unknown action' using errcode = '22023';
  end if;

  select * into v_request from public.approval_requests where id = p_request_id for update;
  if not found or not private.is_business_member(v_request.business_id) then
    raise exception 'Approval request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'This request has already been decided' using errcode = '22023';
  end if;

  select * into v_step from public.approval_steps
  where approval_id = v_request.id and step_number = v_request.current_step;

  select r.key into v_role_key
  from public.memberships m join public.business_roles r on r.id = m.role_id
  where m.business_id = v_request.business_id and m.user_id = v_user and m.status = 'active';
  v_is_owner := v_role_key = 'owner';

  if not private.has_permission(v_request.business_id, 'approvals.act') then
    v_refusal := 'You do not have permission to act on approvals';
  elsif v_request.separation_of_duties and v_request.requested_by = v_user then
    v_refusal := 'You cannot approve your own request';
  elsif v_role_key is distinct from v_step.approver_role and not v_is_owner then
    v_refusal := 'This step must be decided by a ' || initcap(v_step.approver_role);
  elsif v_request.separation_of_duties and exists (
    select 1 from public.approval_steps s
    where s.approval_id = v_request.id and s.approver_user_id = v_user
  ) then
    v_refusal := 'You have already approved an earlier step of this request';
  end if;

  if v_refusal is not null then
    perform private.record_security_event(
      v_request.business_id, 'approval.refused', 'approval_request', v_request.id,
      jsonb_build_object('reason', v_refusal, 'action', p_action, 'step', v_request.current_step)
    );
    return jsonb_build_object('ok', false, 'error', v_refusal);
  end if;

  if p_action in ('reject', 'request_changes') and v_comment is null then
    raise exception 'Please add a comment explaining your decision' using errcode = '22023';
  end if;

  select count(*) into v_total from public.approval_steps where approval_id = v_request.id;

  if p_action = 'approve' then
    update public.approval_steps set status = 'approved', approver_user_id = v_user, acted_at = now() where id = v_step.id;
    insert into public.approval_actions (business_id, approval_id, action_by, action, step_number, comments)
    values (v_request.business_id, v_request.id, v_user, 'approved', v_step.step_number, v_comment);

    if v_step.step_number < v_total then
      update public.approval_requests set current_step = current_step + 1 where id = v_request.id
      returning * into v_request;
      update public.approval_steps set status = 'pending' where approval_id = v_request.id and step_number = v_request.current_step;
      perform private.notify_step_approvers(v_request);
      return jsonb_build_object('ok', true, 'status', 'pending', 'step', v_request.current_step);
    end if;

    update public.approval_requests set status = 'approved', decided_at = now() where id = v_request.id;
    perform private.dispatch_approval_hook(v_request.id, v_request.entity_type, 'approved');
    perform private.notify(v_request.business_id, v_request.requested_by, 'approval.decided',
      'Approved: ' || v_request.title, 'Your request was approved.', '/approvals/' || v_request.id);
    return jsonb_build_object('ok', true, 'status', 'approved');
  end if;

  update public.approval_steps
  set status = case when p_action = 'reject' then 'rejected' else 'changes_requested' end::public.approval_step_status,
      approver_user_id = v_user, acted_at = now()
  where id = v_step.id;
  update public.approval_steps set status = 'skipped' where approval_id = v_request.id and status = 'waiting';
  update public.approval_requests
  set status = case when p_action = 'reject' then 'rejected' else 'changes_requested' end::public.approval_status,
      decided_at = now()
  where id = v_request.id;
  insert into public.approval_actions (business_id, approval_id, action_by, action, step_number, comments)
  values (v_request.business_id, v_request.id, v_user,
          case when p_action = 'reject' then 'rejected' else 'changes_requested' end, v_step.step_number, v_comment);
  perform private.dispatch_approval_hook(v_request.id, v_request.entity_type,
    case when p_action = 'reject' then 'rejected' else 'changes_requested' end);
  perform private.notify(v_request.business_id, v_request.requested_by, 'approval.decided',
    case when p_action = 'reject' then 'Rejected: ' else 'Changes requested: ' end || v_request.title,
    v_comment, '/approvals/' || v_request.id);
  return jsonb_build_object('ok', true, 'status', case when p_action = 'reject' then 'rejected' else 'changes_requested' end);
end;
$$;

-- The requester (or an approvals.configure holder) can withdraw a pending request.
create function public.cancel_approval(p_request_id uuid, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_request public.approval_requests;
begin
  select * into v_request from public.approval_requests where id = p_request_id for update;
  if not found or not private.is_business_member(v_request.business_id) then
    raise exception 'Approval request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Only pending requests can be withdrawn' using errcode = '22023';
  end if;
  if v_request.requested_by <> v_user and not private.has_permission(v_request.business_id, 'approvals.configure') then
    raise exception 'Only the requester can withdraw this request' using errcode = '42501';
  end if;
  update public.approval_requests set status = 'cancelled', decided_at = now() where id = v_request.id;
  update public.approval_steps set status = 'skipped' where approval_id = v_request.id and status in ('pending', 'waiting');
  insert into public.approval_actions (business_id, approval_id, action_by, action, comments)
  values (v_request.business_id, v_request.id, v_user, 'cancelled', nullif(btrim(coalesce(p_comment, '')), ''));
  perform private.dispatch_approval_hook(v_request.id, v_request.entity_type, 'cancelled');
end;
$$;

-- -----------------------------------------------------------------------------
-- Per-business defaults (seeded for new and existing businesses)
-- Modules append their own defaults by extending private.seed_business_defaults.
-- -----------------------------------------------------------------------------
create function private.seed_approval_defaults(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.approval_rules where business_id = p_business_id) then
    return;
  end if;
  insert into public.approval_rules (business_id, name, entity_type, min_amount, max_amount, steps) values
    (p_business_id, 'Expenses under 5,000', 'expense', 0, 5000, array['manager']),
    (p_business_id, 'Expenses of 5,000 or more', 'expense', 5000, null, array['manager', 'owner']),
    (p_business_id, 'Stock adjustments', 'stock_adjustment', 0, null, array['manager']),
    (p_business_id, 'Daily closing', 'daily_closing', 0, null, array['manager']);
end;
$$;

create function private.on_business_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_approval_defaults(new.id);
  return new;
end;
$$;

-- Runs after create_business has inserted the roles (rule steps reference role keys),
-- so seeding is deferred to the end of the statement via a constraint trigger.
create constraint trigger businesses_seed_defaults
  after insert on public.businesses
  deferrable initially deferred
  for each row execute function private.on_business_created();

select private.seed_approval_defaults(id) from public.businesses;

-- -----------------------------------------------------------------------------
-- Audit triggers
-- -----------------------------------------------------------------------------
create trigger approval_rules_audit after insert or update or delete on public.approval_rules
  for each row execute function private.record_audit();
create trigger approval_requests_audit after insert or update on public.approval_requests
  for each row execute function private.record_audit();

-- -----------------------------------------------------------------------------
-- Privileges and RLS
-- -----------------------------------------------------------------------------
revoke all on public.notifications, public.notification_preferences, public.security_events,
  public.approval_rules, public.approval_requests, public.approval_steps, public.approval_actions
  from anon, authenticated;

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.security_events enable row level security;
alter table public.approval_rules enable row level security;
alter table public.approval_requests enable row level security;
alter table public.approval_steps enable row level security;
alter table public.approval_actions enable row level security;

grant select on public.notifications to authenticated;
create policy notifications_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) and private.is_business_member(business_id));

grant select, insert, update, delete on public.notification_preferences to authenticated;
create policy notification_preferences_own on public.notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on public.security_events to authenticated;
create policy security_events_auditors on public.security_events
  for select to authenticated
  using (business_id is not null and private.has_permission(business_id, 'audit.view'));

grant select, delete on public.approval_rules to authenticated;
grant insert (business_id, name, entity_type, min_amount, max_amount, steps, separation_of_duties, is_active)
  on public.approval_rules to authenticated;
grant update (name, min_amount, max_amount, steps, separation_of_duties, is_active) on public.approval_rules to authenticated;
create policy approval_rules_select on public.approval_rules
  for select to authenticated using (private.is_business_member(business_id));
create policy approval_rules_insert on public.approval_rules
  for insert to authenticated with check (private.has_permission(business_id, 'approvals.configure'));
create policy approval_rules_update on public.approval_rules
  for update to authenticated
  using (private.has_permission(business_id, 'approvals.configure'))
  with check (private.has_permission(business_id, 'approvals.configure'));
create policy approval_rules_delete on public.approval_rules
  for delete to authenticated using (private.has_permission(business_id, 'approvals.configure'));

-- Requests: the requester, approvers, rule managers and auditors can see them.
create function private.can_view_approval(p_business_id uuid, p_requested_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_requested_by = (select auth.uid())
      or private.has_permission(p_business_id, 'approvals.act')
      or private.has_permission(p_business_id, 'approvals.configure')
      or private.has_permission(p_business_id, 'audit.view');
$$;

grant select on public.approval_requests, public.approval_steps, public.approval_actions to authenticated;
create policy approval_requests_select on public.approval_requests
  for select to authenticated using (private.can_view_approval(business_id, requested_by));
create policy approval_steps_select on public.approval_steps
  for select to authenticated using (exists (
    select 1 from public.approval_requests r where r.id = approval_id and private.can_view_approval(r.business_id, r.requested_by)
  ));
create policy approval_actions_select on public.approval_actions
  for select to authenticated using (exists (
    select 1 from public.approval_requests r where r.id = approval_id and private.can_view_approval(r.business_id, r.requested_by)
  ));

-- service_role
grant select, insert, update, delete on public.notifications, public.notification_preferences,
  public.approval_rules, public.approval_requests, public.approval_steps to service_role;
grant select on public.security_events, public.approval_actions to service_role;

-- Functions
revoke execute on all functions in schema private from public;
grant execute on function private.is_business_member(uuid), private.has_permission(uuid, text),
  private.is_business_owner(uuid), private.my_permissions(uuid), private.shares_business(uuid),
  private.is_platform_admin(), private.can_view_approval(uuid, uuid)
  to authenticated;

revoke execute on function public.mark_notifications_read(uuid, uuid[]) from public, anon;
revoke execute on function public.act_on_approval(uuid, text, text) from public, anon;
revoke execute on function public.cancel_approval(uuid, text) from public, anon;
grant execute on function public.mark_notifications_read(uuid, uuid[]),
  public.act_on_approval(uuid, text, text), public.cancel_approval(uuid, text)
  to authenticated, service_role;

-- Realtime for the notification bell (publication exists on Supabase only).
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
