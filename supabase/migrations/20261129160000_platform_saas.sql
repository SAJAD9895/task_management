-- =============================================================================
-- Phase 9 · SaaS platform: plans, subscriptions, billing, payments, limits,
-- support tickets, platform settings.
--
-- Platform administration is separate from tenant administration: every write
-- here requires private.is_platform_admin(); no tenant role grants it.
-- Tenants may read their own subscription and open support tickets.
-- =============================================================================

create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  price numeric(18, 2) not null default 0 check (price >= 0),
  currency char(3) not null default 'INR',
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year')),
  limits jsonb not null default '{}'::jsonb,
  features text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'archived')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'cancelled')),
  start_date date not null default current_date,
  current_period_end date not null,
  cancel_at date,
  provider text not null default 'manual' check (provider in ('manual', 'stripe')),
  provider_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.billing_events (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  event_type text not null,
  amount numeric(18, 2),
  currency char(3),
  provider_reference text,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index billing_events_provider_ref on public.billing_events (provider_reference) where provider_reference is not null;
create trigger billing_events_immutable before update or delete on public.billing_events
  for each row execute function private.audit_logs_immutable();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  amount numeric(18, 2) not null check (amount > 0),
  currency char(3) not null,
  status text not null default 'succeeded' check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  method text not null default 'manual' check (method in ('manual', 'bank_transfer', 'card', 'upi', 'stripe')),
  reference text check (reference is null or char_length(reference) <= 120),
  paid_at timestamptz,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  opened_by uuid references auth.users (id) on delete set null,
  subject text not null check (char_length(btrim(subject)) between 3 and 200),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'pending', 'resolved', 'closed')),
  assigned_admin uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets (status, updated_at desc);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  is_staff boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

create table public.platform_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger subscription_plans_touch before update on public.subscription_plans for each row execute function private.touch_updated_at();
create trigger subscriptions_touch before update on public.subscriptions for each row execute function private.touch_updated_at();
create trigger support_tickets_touch before update on public.support_tickets for each row execute function private.touch_updated_at();

insert into public.subscription_plans (code, name, description, price, limits, features, sort_order) values
  ('free', 'Free', 'For trying the platform with a small team.', 0,
    '{"max_members": 3, "max_warehouses": 1, "max_accounts": 2}', '{tasks,finance,inventory}', 1),
  ('starter', 'Starter', 'For small businesses running daily operations.', 1499,
    '{"max_members": 15, "max_warehouses": 3, "max_accounts": 10}', '{tasks,finance,inventory,approvals,reports}', 2),
  ('business', 'Business', 'Full controls, auditing and unusual-activity detection.', 4999,
    '{"max_members": 100, "max_warehouses": 20, "max_accounts": 50}', '{tasks,finance,inventory,approvals,reports,auditing}', 3),
  ('enterprise', 'Enterprise', 'Custom limits and support.', 0,
    '{}', '{tasks,finance,inventory,approvals,reports,auditing}', 4);

insert into public.platform_settings (key, value) values
  ('signup.enabled', 'true'),
  ('trial.days', '14'),
  ('trial.plan', '"starter"'),
  ('support.email', '""');

-- -----------------------------------------------------------------------------
-- Limits
-- -----------------------------------------------------------------------------
create function private.plan_limit(p_business_id uuid, p_key text)
returns integer
language sql stable security definer set search_path = ''
as $$
  select nullif(p.limits ->> p_key, '')::integer
  from public.subscriptions s join public.subscription_plans p on p.id = s.plan_id
  where s.business_id = p_business_id;
$$;

create function private.enforce_limit(p_business_id uuid, p_key text, p_current integer, p_label text)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_limit integer := private.plan_limit(p_business_id, p_key);
begin
  if v_limit is not null and p_current >= v_limit then
    raise exception 'Your plan allows % %. Upgrade to add more.', v_limit, p_label using errcode = 'P0001';
  end if;
end;
$$;

create function private.limit_warehouses() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.enforce_limit(new.business_id, 'max_warehouses',
    (select count(*)::int from public.warehouses where business_id = new.business_id and status = 'active'), 'warehouses');
  return new;
end;
$$;
create trigger warehouses_limit before insert on public.warehouses for each row execute function private.limit_warehouses();

create function private.limit_accounts() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.enforce_limit(new.business_id, 'max_accounts',
    (select count(*)::int from public.financial_accounts where business_id = new.business_id and status = 'active'), 'accounts');
  return new;
end;
$$;
create trigger financial_accounts_limit before insert on public.financial_accounts for each row execute function private.limit_accounts();

create function private.limit_invitations() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.enforce_limit(new.business_id, 'max_members',
    (select count(*)::int from public.memberships where business_id = new.business_id and status = 'active')
    + (select count(*)::int from public.invitations where business_id = new.business_id and status = 'pending' and expires_at > now()),
    'employees');
  return new;
end;
$$;
create trigger invitations_limit before insert on public.invitations for each row execute function private.limit_invitations();

-- New businesses start on a trial of the configured plan.
create function private.seed_subscription(p_business_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan uuid;
  v_days integer;
begin
  if exists (select 1 from public.subscriptions where business_id = p_business_id) then return; end if;
  select coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'trial.days'), 14) into v_days;
  select id into v_plan from public.subscription_plans
  where code = coalesce((select value #>> '{}' from public.platform_settings where key = 'trial.plan'), 'starter');
  insert into public.subscriptions (business_id, plan_id, status, current_period_end)
  values (p_business_id, coalesce(v_plan, (select id from public.subscription_plans where code = 'free')), 'trialing', current_date + v_days);
end;
$$;

create or replace function private.on_business_created()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.seed_approval_defaults(new.id);
  perform private.seed_finance_defaults(new.id);
  perform private.seed_subscription(new.id);
  return new;
end;
$$;

select private.seed_subscription(id) from public.businesses;

-- -----------------------------------------------------------------------------
-- Platform admin RPCs
-- -----------------------------------------------------------------------------
create function private.require_platform_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Platform administrators only' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_set_business_status(p_business_id uuid, p_status public.business_status, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Give a reason' using errcode = '22023';
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  insert into public.billing_events (business_id, event_type, payload, created_by)
  values (p_business_id, 'business.' || p_status, jsonb_build_object('reason', btrim(p_reason)), (select auth.uid()));
end;
$$;

create function public.admin_change_plan(p_business_id uuid, p_plan_id uuid, p_status text, p_period_end date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  insert into public.subscriptions (business_id, plan_id, status, current_period_end)
  values (p_business_id, p_plan_id, p_status, p_period_end)
  on conflict (business_id) do update set plan_id = excluded.plan_id, status = excluded.status, current_period_end = excluded.current_period_end;
  insert into public.billing_events (business_id, subscription_id, event_type, payload, created_by)
  select p_business_id, s.id, 'subscription.changed',
         jsonb_build_object('plan_id', p_plan_id, 'status', p_status, 'period_end', p_period_end), (select auth.uid())
  from public.subscriptions s where s.business_id = p_business_id;
end;
$$;

create function public.admin_record_payment(p_business_id uuid, p_amount text, p_method text, p_reference text, p_extend_days integer default 30)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_sub public.subscriptions;
  v_plan public.subscription_plans;
  v_id uuid;
begin
  perform private.require_platform_admin();
  select * into v_sub from public.subscriptions where business_id = p_business_id for update;
  if not found then raise exception 'No subscription for this business' using errcode = 'P0002'; end if;
  select * into v_plan from public.subscription_plans where id = v_sub.plan_id;
  insert into public.payments (business_id, subscription_id, amount, currency, method, reference, paid_at, recorded_by)
  values (p_business_id, v_sub.id, private.parse_money(p_amount), v_plan.currency, p_method, nullif(btrim(coalesce(p_reference, '')), ''),
          now(), (select auth.uid()))
  returning id into v_id;
  update public.subscriptions
  set status = 'active', current_period_end = greatest(current_period_end, current_date) + greatest(coalesce(p_extend_days, 30), 0)
  where id = v_sub.id;
  insert into public.billing_events (business_id, subscription_id, event_type, amount, currency, payload, created_by)
  values (p_business_id, v_sub.id, 'payment.recorded', private.parse_money(p_amount), v_plan.currency,
          jsonb_build_object('payment_id', v_id, 'method', p_method), (select auth.uid()));
  return v_id;
end;
$$;

create function public.platform_overview()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'businesses', (select count(*) from public.businesses),
    'active_businesses', (select count(*) from public.businesses where status = 'active'),
    'suspended_businesses', (select count(*) from public.businesses where status = 'suspended'),
    'users', (select count(*) from public.profiles),
    'new_businesses_30d', (select count(*) from public.businesses where created_at >= now() - interval '30 days'),
    'subscriptions', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.subscriptions group by status) s), '{}'::jsonb),
    'mrr', (select coalesce(sum(case when p.billing_interval = 'year' then p.price / 12 else p.price end), 0)::numeric(18, 2)::text
            from public.subscriptions s join public.subscription_plans p on p.id = s.plan_id where s.status = 'active'),
    'payments_30d', (select coalesce(sum(amount), 0)::numeric(18, 2)::text from public.payments where status = 'succeeded' and paid_at >= now() - interval '30 days'),
    'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'pending')),
    'security_events_24h', (select count(*) from public.security_events where created_at >= now() - interval '1 day'),
    'audit_events_24h', (select count(*) from public.audit_logs where created_at >= now() - interval '1 day'),
    'logins_24h', (select count(*) from public.user_sessions where login_at >= now() - interval '1 day'),
    'signups_by_day', coalesce((select jsonb_agg(jsonb_build_object('date', d, 'count', n) order by d) from (
        select created_at::date d, count(*) n from public.profiles where created_at >= now() - interval '30 days' group by 1) s), '[]'::jsonb)
  );
end;
$$;

-- Per-business stats for the admin business list (no tenant records exposed).
create function public.admin_business_list()
returns table (id uuid, name text, slug text, status public.business_status, created_at timestamptz, owner_email text,
               members bigint, plan_name text, subscription_status text, current_period_end date)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select b.id, b.name, b.slug, b.status, b.created_at,
    (select p.email from public.memberships m join public.business_roles r on r.id = m.role_id join public.profiles p on p.id = m.user_id
     where m.business_id = b.id and r.key = 'owner' and m.status = 'active' order by m.joined_at limit 1),
    (select count(*) from public.memberships m where m.business_id = b.id and m.status = 'active'),
    sp.name, s.status, s.current_period_end
  from public.businesses b
  left join public.subscriptions s on s.business_id = b.id
  left join public.subscription_plans sp on sp.id = s.plan_id
  order by b.created_at desc;
end;
$$;

create function public.admin_user_list()
returns table (id uuid, full_name text, email text, created_at timestamptz, businesses bigint, last_login timestamptz, is_platform_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select p.id, p.full_name, p.email, p.created_at,
    (select count(*) from public.memberships m where m.user_id = p.id and m.status = 'active'),
    (select max(login_at) from public.user_sessions u where u.user_id = p.id),
    exists (select 1 from public.platform_admins a where a.user_id = p.id and a.status = 'active')
  from public.profiles p order by p.created_at desc;
end;
$$;

-- Tenant: open a ticket / reply. Staff replies set is_staff.
create function public.create_support_ticket(p_business_id uuid, p_subject text, p_body text, p_priority text default 'normal')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_member(p_business_id);
  insert into public.support_tickets (business_id, opened_by, subject, priority)
  values (p_business_id, (select auth.uid()), btrim(p_subject), p_priority) returning id into v_id;
  insert into public.support_messages (ticket_id, author_id, body) values (v_id, (select auth.uid()), btrim(p_body));
  return v_id;
end;
$$;

create function public.reply_support_ticket(p_ticket_id uuid, p_body text, p_status text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.support_tickets;
  v_staff boolean := private.is_platform_admin();
begin
  select * into v_t from public.support_tickets where id = p_ticket_id for update;
  if not found or not (v_staff or private.is_business_member(v_t.business_id)) then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  insert into public.support_messages (ticket_id, author_id, is_staff, body) values (p_ticket_id, (select auth.uid()), v_staff, btrim(p_body));
  update public.support_tickets
  set status = coalesce(case when v_staff then p_status end, case when v_staff then 'pending' else 'open' end),
      assigned_admin = case when v_staff then coalesce(assigned_admin, (select auth.uid())) else assigned_admin end
  where id = p_ticket_id;
  if v_staff and v_t.opened_by is not null then
    perform private.notify(v_t.business_id, v_t.opened_by, 'support.reply', 'Support replied: ' || v_t.subject, left(btrim(p_body), 200), '/support');
  end if;
end;
$$;

-- Suspended businesses: members lose access (memberships stay; business hidden by DAL and RLS helpers).
create or replace function private.is_business_member(p_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m join public.businesses b on b.id = m.business_id
    where m.business_id = p_business_id and m.user_id = (select auth.uid()) and m.status = 'active' and b.status = 'active'
  );
$$;

create or replace function private.has_permission(p_business_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.business_roles r on r.id = m.role_id
    join public.businesses b on b.id = m.business_id
    where m.business_id = p_business_id and m.user_id = (select auth.uid()) and m.status = 'active' and b.status = 'active'
      and (r.key = 'owner' or p_permission = any (r.permissions))
  );
$$;

-- -----------------------------------------------------------------------------
-- Audit, privileges, RLS
-- -----------------------------------------------------------------------------
create trigger subscription_plans_audit after insert or update on public.subscription_plans for each row execute function private.record_audit();
create trigger subscriptions_audit after insert or update on public.subscriptions for each row execute function private.record_audit();

revoke all on public.subscription_plans, public.subscriptions, public.billing_events, public.payments,
  public.support_tickets, public.support_messages, public.platform_settings from anon, authenticated;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;
alter table public.payments enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.platform_settings enable row level security;

-- Plans: everyone signed in can read active plans; admins manage.
grant select on public.subscription_plans to authenticated;
grant insert (code, name, description, price, currency, billing_interval, limits, features, status, sort_order),
      update (name, description, price, currency, billing_interval, limits, features, status, sort_order)
  on public.subscription_plans to authenticated;
create policy plans_select on public.subscription_plans for select to authenticated using (status = 'active' or private.is_platform_admin());
create policy plans_insert on public.subscription_plans for insert to authenticated with check (private.is_platform_admin());
create policy plans_update on public.subscription_plans for update to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());

grant select on public.subscriptions, public.payments, public.billing_events to authenticated;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (private.is_platform_admin() or private.has_permission(business_id, 'business.manage'));
create policy payments_select on public.payments for select to authenticated
  using (private.is_platform_admin() or private.has_permission(business_id, 'business.manage'));
create policy billing_events_select on public.billing_events for select to authenticated using (private.is_platform_admin());

grant select on public.support_tickets, public.support_messages to authenticated;
create policy support_tickets_select on public.support_tickets for select to authenticated
  using (private.is_platform_admin() or private.is_business_member(business_id));
create policy support_messages_select on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id
                 and (private.is_platform_admin() or private.is_business_member(t.business_id))));

grant select, insert, update on public.platform_settings to authenticated;
create policy platform_settings_all on public.platform_settings for all to authenticated
  using (private.is_platform_admin()) with check (private.is_platform_admin());

-- Platform admins may read every profile (user directory), never tenant records.
create policy profiles_platform_admin on public.profiles for select to authenticated using (private.is_platform_admin());

grant select, insert, update on public.subscription_plans, public.subscriptions, public.payments, public.support_tickets,
  public.support_messages, public.platform_settings to service_role;
grant select, insert on public.billing_events to service_role;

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
    'admin_set_business_status(uuid, public.business_status, text)', 'admin_change_plan(uuid, uuid, text, date)',
    'admin_record_payment(uuid, text, text, text, integer)', 'platform_overview()', 'admin_business_list()', 'admin_user_list()',
    'create_support_ticket(uuid, text, text, text)', 'reply_support_ticket(uuid, text, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
