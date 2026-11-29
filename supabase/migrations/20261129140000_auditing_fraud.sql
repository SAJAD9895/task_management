-- =============================================================================
-- Phase 8 · Auditing, unusual-activity detection, login history
--
-- Detection is rule-based and configurable (business_settings 'fraud_rules').
-- Alerts describe patterns for review; they never label a person as fraudulent.
-- Monitoring is limited to business records in this app (no keystrokes, no
-- private communication).
-- =============================================================================

create type public.alert_severity as enum ('low', 'medium', 'high', 'critical');
create type public.alert_status as enum ('new', 'under_investigation', 'confirmed_issue', 'false_positive', 'resolved');
create type public.finding_status as enum ('open', 'in_progress', 'resolved', 'accepted_risk');

-- -----------------------------------------------------------------------------
-- Login history
-- -----------------------------------------------------------------------------
create table public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete cascade,
  login_at timestamptz not null default now(),
  logout_at timestamptz,
  device_metadata jsonb not null default '{}'::jsonb
);
create index user_sessions_user_idx on public.user_sessions (user_id, login_at desc);
create index user_sessions_business_idx on public.user_sessions (business_id, login_at desc);

create function public.record_login(p_business_id uuid default null, p_device jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  insert into public.user_sessions (user_id, business_id, device_metadata)
  values (
    v_user,
    case when p_business_id is not null and private.is_business_member(p_business_id) then p_business_id end,
    jsonb_build_object('user_agent', left(coalesce(p_device ->> 'user_agent', ''), 300))
  );
end;
$$;

create function public.record_logout()
returns void
language sql security definer set search_path = ''
as $$
  update public.user_sessions set logout_at = now()
  where id = (
    select id from public.user_sessions
    where user_id = (select auth.uid()) and logout_at is null order by login_at desc limit 1
  );
$$;

-- Server actions record refused access to restricted areas (feeds a detection rule).
create function public.record_access_denied(p_business_id uuid, p_area text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.is_business_member(p_business_id) then return; end if;
  perform private.record_security_event(p_business_id, 'access.denied', null, null,
    jsonb_build_object('area', left(coalesce(p_area, ''), 100)));
end;
$$;

-- -----------------------------------------------------------------------------
-- Audits, checklists, findings
-- -----------------------------------------------------------------------------
create table public.audit_checklists (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  checklist_type text not null check (checklist_type in ('financial', 'inventory', 'operational')),
  items text[] not null check (cardinality(items) between 1 and 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.audits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  audit_type text not null check (audit_type in ('financial', 'inventory', 'operational')),
  checklist_id uuid,
  period_start date,
  period_end date,
  status text not null default 'in_progress' check (status in ('planned', 'in_progress', 'completed')),
  results jsonb not null default '{}'::jsonb,
  summary text check (summary is null or char_length(summary) <= 4000),
  auditor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (business_id, id),
  check (period_end is null or period_start is null or period_end >= period_start),
  foreign key (business_id, checklist_id) references public.audit_checklists (business_id, id) on delete set null (checklist_id)
);

create table public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  audit_id uuid,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text not null check (char_length(btrim(description)) between 2 and 4000),
  severity public.alert_severity not null default 'medium',
  status public.finding_status not null default 'open',
  entity_type text,
  entity_id uuid,
  assigned_to uuid references auth.users (id) on delete set null,
  due_date date,
  resolution text check (resolution is null or char_length(resolution) <= 4000),
  created_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (business_id, audit_id) references public.audits (business_id, id) on delete set null (audit_id)
);
create index audit_findings_business_idx on public.audit_findings (business_id, status, created_at desc);
create trigger audit_findings_touch before update on public.audit_findings for each row execute function private.touch_updated_at();

create function public.update_finding_status(p_finding_id uuid, p_status public.finding_status, p_resolution text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_f public.audit_findings;
begin
  select * into v_f from public.audit_findings where id = p_finding_id for update;
  if not found or not private.is_business_member(v_f.business_id) then
    raise exception 'Finding not found' using errcode = 'P0002';
  end if;
  if not (private.has_permission(v_f.business_id, 'audit.manage') or v_f.assigned_to = (select auth.uid())) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if p_status in ('resolved', 'accepted_risk') and nullif(btrim(coalesce(p_resolution, '')), '') is null then
    raise exception 'Describe how this was resolved' using errcode = '22023';
  end if;
  if p_status = 'accepted_risk' and not private.has_permission(v_f.business_id, 'audit.manage') then
    raise exception 'Only an auditor can accept a risk' using errcode = '42501';
  end if;
  update public.audit_findings
  set status = p_status,
      resolution = coalesce(nullif(btrim(coalesce(p_resolution, '')), ''), resolution),
      resolved_at = case when p_status in ('resolved', 'accepted_risk') then now() end
  where id = p_finding_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Alerts
-- -----------------------------------------------------------------------------
create table public.fraud_alerts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  rule_key text not null,
  severity public.alert_severity not null,
  entity_type text,
  entity_id uuid,
  subject_user_id uuid references auth.users (id) on delete set null,
  title text not null,
  description text not null,
  details jsonb not null default '{}'::jsonb,
  fingerprint text not null,
  status public.alert_status not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, fingerprint)
);
create index fraud_alerts_business_idx on public.fraud_alerts (business_id, status, created_at desc);
create trigger fraud_alerts_touch before update on public.fraud_alerts for each row execute function private.touch_updated_at();

create table public.fraud_alert_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  alert_id uuid not null references public.fraud_alerts (id) on delete cascade,
  action_by uuid references auth.users (id) on delete set null,
  action text not null,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create trigger fraud_alert_events_immutable before update or delete on public.fraud_alert_events
  for each row execute function private.audit_logs_immutable();

create function private.fraud_config(p_business_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', true,
    'duplicate_days', 3,
    'frequency_multiplier', 3,
    'frequency_min_count', 5,
    'split_window_days', 7,
    'split_margin_pct', 10,
    'split_min_count', 3,
    'hours_start', '07:00',
    'hours_end', '22:00',
    'adjustment_min_qty', 10,
    'adjustment_pct', 20,
    'refused_approval_count', 3,
    'refused_approval_days', 7,
    'access_denied_count', 5,
    'cash_discrepancy_count', 3,
    'cash_discrepancy_days', 30
  ) || coalesce((select setting_value from public.business_settings where business_id = p_business_id and setting_key = 'fraud_rules'), '{}'::jsonb);
$$;

create function private.raise_alert(
  p_business_id uuid, p_rule text, p_severity public.alert_severity, p_entity_type text, p_entity_id uuid,
  p_subject uuid, p_title text, p_description text, p_details jsonb, p_fingerprint text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.fraud_alerts (business_id, rule_key, severity, entity_type, entity_id, subject_user_id, title, description, details, fingerprint)
  values (p_business_id, p_rule, p_severity, p_entity_type, p_entity_id, p_subject, p_title, p_description, coalesce(p_details, '{}'), p_fingerprint)
  on conflict (business_id, fingerprint) do nothing
  returning id into v_id;
  if v_id is not null and p_severity in ('high', 'critical') then
    perform private.notify(p_business_id, u, 'audit.alert', 'Review recommended: ' || p_title, p_description,
      '/auditing/alerts/' || v_id)
    from private.members_with_permission(p_business_id, 'audit.view') u;
  end if;
end;
$$;

-- Expense rules: duplicate, split below threshold, frequency, outside hours.
create function private.check_expense_rules(p_txn public.financial_transactions)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c jsonb := private.fraud_config(p_txn.business_id);
  v_dup uuid;
  v_threshold numeric;
  v_split integer;
  v_today integer;
  v_avg numeric;
  v_tz text;
  v_local time;
begin
  if not (c ->> 'enabled')::boolean or p_txn.type <> 'expense' or p_txn.reversal_of is not null then return; end if;

  select id into v_dup from public.financial_transactions t
  where t.business_id = p_txn.business_id and t.id <> p_txn.id and t.type = 'expense' and t.reversal_of is null
    and t.amount = p_txn.amount and t.status not in ('cancelled', 'rejected', 'draft')
    and coalesce(t.vendor_id, t.category_id) = coalesce(p_txn.vendor_id, p_txn.category_id)
    and abs(t.transaction_date - p_txn.transaction_date) <= (c ->> 'duplicate_days')::int
  order by t.created_at limit 1;
  if v_dup is not null then
    perform private.raise_alert(p_txn.business_id, 'duplicate_expense', 'medium', 'financial_transaction', p_txn.id, p_txn.created_by,
      'Possible duplicate expense',
      'An expense of ' || p_txn.amount || ' ' || p_txn.currency || ' matches another one for the same payee within '
        || (c ->> 'duplicate_days') || ' days. Check whether both are genuine.',
      jsonb_build_object('other_transaction_id', v_dup, 'amount', p_txn.amount::text),
      'dup:' || least(p_txn.id, v_dup) || ':' || greatest(p_txn.id, v_dup));
  end if;

  select min(min_amount) into v_threshold from public.approval_rules
  where business_id = p_txn.business_id and entity_type = 'expense' and is_active and cardinality(steps) > 1 and min_amount > 0;
  if v_threshold is not null and p_txn.amount < v_threshold
     and p_txn.amount >= v_threshold * (1 - (c ->> 'split_margin_pct')::numeric / 100) then
    select count(*) into v_split from public.financial_transactions t
    where t.business_id = p_txn.business_id and t.created_by = p_txn.created_by and t.type = 'expense'
      and t.status not in ('cancelled', 'draft') and t.reversal_of is null
      and t.amount < v_threshold and t.amount >= v_threshold * (1 - (c ->> 'split_margin_pct')::numeric / 100)
      and t.created_at >= now() - make_interval(days => (c ->> 'split_window_days')::int);
    if v_split >= (c ->> 'split_min_count')::int then
      perform private.raise_alert(p_txn.business_id, 'below_threshold_pattern', 'high', 'financial_transaction', p_txn.id, p_txn.created_by,
        'Several expenses just below the approval limit',
        v_split || ' expenses in ' || (c ->> 'split_window_days') || ' days were recorded just under ' || v_threshold
          || ', where a second approval is required. This can be legitimate; review the related expenses.',
        jsonb_build_object('count', v_split, 'threshold', v_threshold::text),
        'split:' || p_txn.created_by || ':' || to_char(now(), 'IYYY-IW'));
    end if;
  end if;

  select count(*) into v_today from public.financial_transactions
  where business_id = p_txn.business_id and created_by = p_txn.created_by and type = 'expense' and created_at::date = current_date;
  select count(*)::numeric / 30 into v_avg from public.financial_transactions
  where business_id = p_txn.business_id and created_by = p_txn.created_by and type = 'expense'
    and created_at >= current_date - 30 and created_at < current_date;
  if v_today >= (c ->> 'frequency_min_count')::int and v_today > greatest(v_avg, 1) * (c ->> 'frequency_multiplier')::numeric then
    perform private.raise_alert(p_txn.business_id, 'unusual_frequency', 'medium', 'financial_transaction', p_txn.id, p_txn.created_by,
      'Unusually many expenses today',
      v_today || ' expenses were recorded by one person today, well above their usual daily level.',
      jsonb_build_object('today', v_today, 'daily_average', round(v_avg, 2)),
      'freq:' || p_txn.created_by || ':' || current_date);
  end if;

  select timezone into v_tz from public.businesses where id = p_txn.business_id;
  v_local := (p_txn.created_at at time zone v_tz)::time;
  if v_local < (c ->> 'hours_start')::time or v_local > (c ->> 'hours_end')::time then
    perform private.raise_alert(p_txn.business_id, 'outside_hours', 'low', 'financial_transaction', p_txn.id, p_txn.created_by,
      'Expense recorded outside operating hours',
      'Recorded at ' || to_char(v_local, 'HH24:MI') || ', outside the configured hours of '
        || (c ->> 'hours_start') || '–' || (c ->> 'hours_end') || '.',
      jsonb_build_object('local_time', to_char(v_local, 'HH24:MI')),
      'hours:' || p_txn.id);
  end if;
end;
$$;

create function private.on_financial_transaction_submitted()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('pending_approval', 'posted') and (tg_op = 'INSERT' or old.status in ('draft', 'changes_requested')) then
    perform private.check_expense_rules(new);
  end if;
  return new;
end;
$$;
create trigger financial_transactions_detect after insert or update of status on public.financial_transactions
  for each row execute function private.on_financial_transaction_submitted();

create function private.on_stock_adjustment_created()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c jsonb := private.fraud_config(new.business_id);
  v_on_hand numeric;
begin
  if not (c ->> 'enabled')::boolean then return new; end if;
  select coalesce(quantity, 0) into v_on_hand from public.stock_balances where product_id = new.product_id and warehouse_id = new.warehouse_id;
  if abs(new.quantity_change) >= (c ->> 'adjustment_min_qty')::numeric
     and abs(new.quantity_change) >= coalesce(v_on_hand, 0) * (c ->> 'adjustment_pct')::numeric / 100 then
    perform private.raise_alert(new.business_id, 'unusual_adjustment', case when new.quantity_change < 0 then 'high' else 'medium' end::public.alert_severity,
      'stock_adjustment', new.id, new.requested_by,
      'Large stock adjustment',
      'An adjustment of ' || new.quantity_change || ' was requested against ' || coalesce(v_on_hand, 0) || ' on hand. Reason given: ' || new.reason,
      jsonb_build_object('change', new.quantity_change::text, 'on_hand', coalesce(v_on_hand, 0)::text),
      'adj:' || new.id);
  end if;
  return new;
end;
$$;
create trigger stock_adjustments_detect after insert on public.stock_adjustments
  for each row execute function private.on_stock_adjustment_created();

create function private.on_security_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c jsonb;
  v_count integer;
begin
  if new.business_id is null then return new; end if;
  c := private.fraud_config(new.business_id);
  if not (c ->> 'enabled')::boolean then return new; end if;
  if new.event_type = 'approval.refused' then
    select count(*) into v_count from public.security_events
    where business_id = new.business_id and user_id = new.user_id and event_type = 'approval.refused'
      and created_at >= now() - make_interval(days => (c ->> 'refused_approval_days')::int);
    if v_count >= (c ->> 'refused_approval_count')::int then
      perform private.raise_alert(new.business_id, 'repeated_refused_approvals', 'high', 'user', new.user_id, new.user_id,
        'Repeated refused approval attempts',
        v_count || ' approval actions by the same person were refused in ' || (c ->> 'refused_approval_days') || ' days (for example approving their own requests).',
        jsonb_build_object('count', v_count), 'refused:' || new.user_id || ':' || to_char(now(), 'IYYY-IW'));
    end if;
  elsif new.event_type = 'access.denied' then
    select count(*) into v_count from public.security_events
    where business_id = new.business_id and user_id = new.user_id and event_type = 'access.denied' and created_at >= now() - interval '1 day';
    if v_count >= (c ->> 'access_denied_count')::int then
      perform private.raise_alert(new.business_id, 'restricted_access_attempts', 'medium', 'user', new.user_id, new.user_id,
        'Repeated attempts to open restricted areas',
        v_count || ' attempts in the last day to open screens or actions this role does not allow.',
        jsonb_build_object('count', v_count), 'denied:' || new.user_id || ':' || current_date);
    end if;
  elsif new.event_type = 'task.self_verification' then
    perform private.raise_alert(new.business_id, 'self_verification_attempt', 'medium', new.entity_type, new.entity_id, new.user_id,
      'Attempt to verify own task', 'Someone tried to verify a task assigned to themselves; verification requires another manager.',
      '{}'::jsonb, 'selfverify:' || new.id);
  end if;
  return new;
end;
$$;
create trigger security_events_detect after insert on public.security_events
  for each row execute function private.on_security_event();

create function private.on_daily_closing()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c jsonb := private.fraud_config(new.business_id);
  v_count integer;
begin
  if not (c ->> 'enabled')::boolean or new.difference = 0 then return new; end if;
  select count(*) into v_count from public.daily_closings
  where business_id = new.business_id and closed_by = new.closed_by and difference <> 0 and status <> 'rejected'
    and closing_date >= new.closing_date - (c ->> 'cash_discrepancy_days')::int;
  if v_count >= (c ->> 'cash_discrepancy_count')::int then
    perform private.raise_alert(new.business_id, 'repeated_cash_discrepancies', 'high', 'daily_closing', new.id, new.closed_by,
      'Repeated cash differences at closing',
      v_count || ' daily closings by the same person in ' || (c ->> 'cash_discrepancy_days') || ' days did not match the expected balance.',
      jsonb_build_object('count', v_count), 'cash:' || new.closed_by || ':' || to_char(new.closing_date, 'YYYY-MM'));
  end if;
  return new;
end;
$$;
create trigger daily_closings_detect after insert on public.daily_closings
  for each row execute function private.on_daily_closing();

create function public.update_alert_status(p_alert_id uuid, p_status public.alert_status, p_notes text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_alert public.fraud_alerts;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  select * into v_alert from public.fraud_alerts where id = p_alert_id for update;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_alert.business_id, 'audit.manage');
  if v_alert.subject_user_id = (select auth.uid()) then
    raise exception 'You cannot investigate an alert about your own activity' using errcode = '42501';
  end if;
  if p_status in ('confirmed_issue', 'false_positive', 'resolved') and v_notes is null then
    raise exception 'Add notes explaining the outcome' using errcode = '22023';
  end if;
  update public.fraud_alerts set status = p_status where id = p_alert_id;
  insert into public.fraud_alert_events (business_id, alert_id, action_by, action, notes)
  values (v_alert.business_id, p_alert_id, (select auth.uid()), p_status::text, v_notes);
end;
$$;

-- Re-run rules over recent expenses (e.g. after changing thresholds).
create function public.run_fraud_checks(p_business_id uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_before integer;
  v_after integer;
  r public.financial_transactions;
begin
  perform private.require_permission(p_business_id, 'audit.manage');
  select count(*) into v_before from public.fraud_alerts where business_id = p_business_id;
  for r in select * from public.financial_transactions
           where business_id = p_business_id and type = 'expense' and status not in ('draft', 'cancelled')
             and created_at >= now() - interval '30 days'
  loop
    perform private.check_expense_rules(r);
  end loop;
  select count(*) into v_after from public.fraud_alerts where business_id = p_business_id;
  return v_after - v_before;
end;
$$;

-- -----------------------------------------------------------------------------
-- Employee activity (business records only)
-- -----------------------------------------------------------------------------
create function public.employee_activity(p_business_id uuid, p_from date, p_to date)
returns table (
  user_id uuid, full_name text, email text, role_name text,
  tasks_created bigint, tasks_completed bigint, tasks_overdue bigint,
  finance_submitted bigint, approvals_processed bigint, inventory_operations bigint,
  logins bigint, last_login timestamptz, record_changes bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.has_permission(p_business_id, 'audit.view') or private.has_permission(p_business_id, 'reports.view')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  return query
  select m.user_id, p.full_name, p.email, r.name,
    (select count(*) from public.tasks t where t.business_id = p_business_id and t.created_by = m.user_id and t.created_at::date between p_from and p_to),
    (select count(*) from public.tasks t join public.task_assignments a on a.task_id = t.id
       where t.business_id = p_business_id and a.user_id = m.user_id and t.status = 'completed' and t.completed_at::date between p_from and p_to),
    (select count(*) from public.tasks t join public.task_assignments a on a.task_id = t.id
       where t.business_id = p_business_id and a.user_id = m.user_id and t.due_date < current_date and t.status in ('assigned', 'in_progress', 'rejected')),
    (select count(*) from public.financial_transactions f where f.business_id = p_business_id and f.created_by = m.user_id
       and f.status not in ('draft', 'cancelled') and f.created_at::date between p_from and p_to),
    (select count(*) from public.approval_actions x where x.business_id = p_business_id and x.action_by = m.user_id
       and x.action in ('approved', 'rejected', 'changes_requested') and x.created_at::date between p_from and p_to),
    (select count(*) from public.stock_movements s where s.business_id = p_business_id and s.created_by = m.user_id and s.created_at::date between p_from and p_to),
    (select count(*) from public.user_sessions u where u.user_id = m.user_id and (u.business_id = p_business_id or u.business_id is null) and u.login_at::date between p_from and p_to),
    (select max(u.login_at) from public.user_sessions u where u.user_id = m.user_id and (u.business_id = p_business_id or u.business_id is null)),
    (select count(*) from public.audit_logs l where l.business_id = p_business_id and l.actor_id = m.user_id and l.created_at::date between p_from and p_to)
  from public.memberships m
  join public.profiles p on p.id = m.user_id
  join public.business_roles r on r.id = m.role_id
  where m.business_id = p_business_id
  order by p.full_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- Audit triggers, privileges, RLS
-- -----------------------------------------------------------------------------
create trigger audit_findings_audit after insert or update on public.audit_findings for each row execute function private.record_audit();
create trigger audits_audit after insert or update on public.audits for each row execute function private.record_audit();
create trigger fraud_alerts_audit after update on public.fraud_alerts for each row execute function private.record_audit();

revoke all on public.user_sessions, public.audit_checklists, public.audits, public.audit_findings, public.fraud_alerts,
  public.fraud_alert_events from anon, authenticated;
alter table public.user_sessions enable row level security;
alter table public.audit_checklists enable row level security;
alter table public.audits enable row level security;
alter table public.audit_findings enable row level security;
alter table public.fraud_alerts enable row level security;
alter table public.fraud_alert_events enable row level security;

grant select on public.user_sessions to authenticated;
create policy user_sessions_select on public.user_sessions for select to authenticated
  using (user_id = (select auth.uid()) or (business_id is not null and private.has_permission(business_id, 'audit.view')));

grant select, delete on public.audit_checklists, public.audits to authenticated;
grant insert (business_id, name, checklist_type, items) on public.audit_checklists to authenticated;
grant update (name, checklist_type, items) on public.audit_checklists to authenticated;
grant insert (business_id, title, audit_type, checklist_id, period_start, period_end, status, results, summary) on public.audits to authenticated;
grant update (title, period_start, period_end, status, results, summary, completed_at) on public.audits to authenticated;
create policy audit_checklists_select on public.audit_checklists for select to authenticated using (private.has_permission(business_id, 'audit.view'));
create policy audit_checklists_insert on public.audit_checklists for insert to authenticated with check (private.has_permission(business_id, 'audit.manage'));
create policy audit_checklists_update on public.audit_checklists for update to authenticated
  using (private.has_permission(business_id, 'audit.manage')) with check (private.has_permission(business_id, 'audit.manage'));
create policy audit_checklists_delete on public.audit_checklists for delete to authenticated using (private.has_permission(business_id, 'audit.manage'));
create policy audits_select on public.audits for select to authenticated using (private.has_permission(business_id, 'audit.view'));
create policy audits_insert on public.audits for insert to authenticated with check (private.has_permission(business_id, 'audit.manage'));
create policy audits_update on public.audits for update to authenticated
  using (private.has_permission(business_id, 'audit.manage')) with check (private.has_permission(business_id, 'audit.manage'));
create policy audits_delete on public.audits for delete to authenticated using (private.has_permission(business_id, 'audit.manage') and status = 'planned');

create function private.stamp_auditor()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.auditor_id := (select auth.uid());
  return new;
end;
$$;
create trigger audits_stamp before insert on public.audits for each row when (current_user = 'authenticated') execute function private.stamp_auditor();
create trigger audit_checklists_stamp before insert on public.audit_checklists for each row when (current_user = 'authenticated') execute function private.stamp_created_by();

grant select on public.audit_findings to authenticated;
grant insert (business_id, audit_id, title, description, severity, entity_type, entity_id, assigned_to, due_date) on public.audit_findings to authenticated;
grant update (title, description, severity, assigned_to, due_date) on public.audit_findings to authenticated;
create policy audit_findings_select on public.audit_findings for select to authenticated
  using (private.has_permission(business_id, 'audit.view') or assigned_to = (select auth.uid()));
create policy audit_findings_insert on public.audit_findings for insert to authenticated with check (private.has_permission(business_id, 'audit.manage'));
create policy audit_findings_update on public.audit_findings for update to authenticated
  using (private.has_permission(business_id, 'audit.manage')) with check (private.has_permission(business_id, 'audit.manage'));
create trigger audit_findings_stamp before insert on public.audit_findings for each row when (current_user = 'authenticated') execute function private.stamp_created_by();

grant select on public.fraud_alerts, public.fraud_alert_events to authenticated;
create policy fraud_alerts_select on public.fraud_alerts for select to authenticated using (private.has_permission(business_id, 'audit.view'));
create policy fraud_alert_events_select on public.fraud_alert_events for select to authenticated using (private.has_permission(business_id, 'audit.view'));

grant select, insert, update on public.user_sessions, public.audit_checklists, public.audits, public.audit_findings, public.fraud_alerts to service_role;
grant select on public.fraud_alert_events to service_role;

revoke execute on all functions in schema private from public;
grant execute on function private.is_business_member(uuid), private.has_permission(uuid, text),
  private.is_business_owner(uuid), private.my_permissions(uuid), private.shares_business(uuid),
  private.is_platform_admin(), private.can_view_approval(uuid, uuid), private.can_view_task(uuid),
  private.is_task_assignee(uuid), private.can_view_finance(uuid), private.can_view_inventory(uuid)
  to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'record_login(uuid, jsonb)', 'record_logout()', 'record_access_denied(uuid, text)',
    'update_finding_status(uuid, public.finding_status, text)', 'update_alert_status(uuid, public.alert_status, text)',
    'run_fraud_checks(uuid)', 'employee_activity(uuid, date, date)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
