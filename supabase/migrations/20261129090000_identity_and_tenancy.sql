-- =============================================================================
-- Phase 2 · Identity and multi-tenancy
--
-- Profiles, businesses, roles & permissions, departments, memberships,
-- invitations, business settings and platform admins — with Row Level Security
-- on every table. Every tenant-owned row carries business_id and is visible only
-- to active members of that business.
--
-- Conventions
--   * Helper functions used by RLS live in the non-exposed `private` schema and
--     are SECURITY DEFINER with an empty search_path (no RLS recursion, no
--     search_path hijacking).
--   * Clients never INSERT businesses, memberships or invitations directly; those
--     go through SECURITY DEFINER RPCs that check permissions explicitly.
--   * Column-level GRANTs limit which columns a client may write, on top of RLS.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
create type public.business_status as enum ('active', 'suspended', 'closed');
create type public.membership_status as enum ('active', 'suspended');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permission catalog (global, read-only for clients)
-- Mirrored in src/config/permissions.ts — a test keeps the two in sync.
-- -----------------------------------------------------------------------------
create table public.permission_catalog (
  key text primary key check (key ~ '^[a-z]+(\.[a-z_]+)+$'),
  module text not null,
  label text not null,
  sort_order integer not null default 0
);

insert into public.permission_catalog (key, module, label, sort_order) values
  ('business.manage',     'settings',  'Manage business profile and settings',          10),
  ('members.view',        'employees', 'View employees',                                20),
  ('members.manage',      'employees', 'Invite and manage employees',                   21),
  ('departments.manage',  'employees', 'Manage departments',                            22),
  ('roles.manage',        'employees', 'Manage roles and permissions',                  23),
  ('tasks.view_all',      'tasks',     'View all tasks',                                30),
  ('tasks.manage',        'tasks',     'Create, assign and review tasks',               31),
  ('finance.view',        'finance',   'View financial records',                        40),
  ('finance.create',      'finance',   'Record income and expenses',                    41),
  ('finance.approve',     'finance',   'Approve financial transactions',                42),
  ('finance.manage',      'finance',   'Manage accounts, categories and closings',      43),
  ('inventory.view',      'inventory', 'View inventory',                                50),
  ('inventory.operate',   'inventory', 'Receive, issue and transfer stock',             51),
  ('inventory.manage',    'inventory', 'Manage products, warehouses and adjustments',   52),
  ('approvals.act',       'approvals', 'Act on approval requests',                      60),
  ('approvals.configure', 'approvals', 'Configure approval rules',                      61),
  ('audit.view',          'auditing',  'View audit logs and employee activity',         70),
  ('audit.manage',        'auditing',  'Record findings and investigate alerts',        71),
  ('reports.view',        'reports',   'View reports',                                  80);

-- Default permissions for the system roles every new business receives.
create function private.default_role_permissions(p_role_key text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_role_key
    when 'manager' then array[
      'members.view', 'tasks.view_all', 'tasks.manage', 'finance.view', 'finance.create',
      'finance.approve', 'inventory.view', 'inventory.operate', 'approvals.act', 'reports.view'
    ]
    when 'employee' then array['finance.create', 'inventory.operate']
    when 'auditor' then array[
      'members.view', 'finance.view', 'inventory.view', 'audit.view', 'audit.manage', 'reports.view'
    ]
    else array[]::text[]
  end;
$$;

-- -----------------------------------------------------------------------------
-- Profiles (the blueprint's `users`; auth.users stays owned by Supabase Auth)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text not null,
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
  last_business_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Businesses (tenants)
-- -----------------------------------------------------------------------------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 48),
  logo_url text check (logo_url is null or char_length(logo_url) <= 2048),
  currency char(3) not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kolkata',
  address text check (address is null or char_length(address) <= 500),
  status public.business_status not null default 'active',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function private.validate_business()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone "%"', new.timezone using errcode = '22023';
  end if;
  new.name := btrim(new.name);
  return new;
end;
$$;

create trigger businesses_validate
  before insert or update on public.businesses
  for each row execute function private.validate_business();

create trigger businesses_touch_updated_at
  before update on public.businesses
  for each row execute function private.touch_updated_at();

alter table public.profiles
  add constraint profiles_last_business_fk
  foreign key (last_business_id) references public.businesses (id) on delete set null;

-- -----------------------------------------------------------------------------
-- Roles (per business, configurable permissions)
-- -----------------------------------------------------------------------------
create table public.business_roles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 300),
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, key),
  unique (business_id, id)
);

create function private.guard_business_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'System roles cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;

  -- Permissions must come from the catalog; store them de-duplicated and sorted.
  if exists (
    select 1 from unnest(new.permissions) as p(key)
    where not exists (select 1 from public.permission_catalog c where c.key = p.key)
  ) then
    raise exception 'Unknown permission in role "%"', new.name using errcode = '22023';
  end if;
  new.permissions := array(select distinct unnest(new.permissions) order by 1);
  new.name := btrim(new.name);

  if tg_op = 'UPDATE' then
    if new.business_id <> old.business_id or new.key <> old.key or new.is_system <> old.is_system then
      raise exception 'Role identity cannot be changed' using errcode = '42501';
    end if;
    if old.key = 'owner' and (new.permissions <> old.permissions or new.name <> old.name) then
      raise exception 'The Owner role cannot be changed' using errcode = '42501';
    end if;
    if old.is_system and new.name <> old.name then
      raise exception 'System roles cannot be renamed' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger business_roles_guard
  before insert or update or delete on public.business_roles
  for each row execute function private.guard_business_role();

create trigger business_roles_touch_updated_at
  before update on public.business_roles
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Departments
-- -----------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text check (description is null or char_length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);

create unique index departments_business_name_key on public.departments (business_id, lower(name));

create trigger departments_touch_updated_at
  before update on public.departments
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Memberships (user ↔ business, one role, optional department)
-- Composite foreign keys guarantee the role and department belong to the same
-- business as the membership.
-- -----------------------------------------------------------------------------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null,
  department_id uuid,
  status public.membership_status not null default 'active',
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, user_id),
  -- Second FK on user_id lets PostgREST embed the member's profile (name, email).
  constraint memberships_user_id_profiles_fkey
    foreign key (user_id) references public.profiles (id) on delete cascade,
  foreign key (business_id, role_id) references public.business_roles (business_id, id) on delete restrict,
  foreign key (business_id, department_id)
    references public.departments (business_id, id) on delete set null (department_id)
);

create index memberships_user_active_idx on public.memberships (user_id) where status = 'active';
create index memberships_role_idx on public.memberships (role_id);
create index memberships_department_idx on public.memberships (department_id);

create trigger memberships_touch_updated_at
  before update on public.memberships
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Business settings (key/value per business)
-- -----------------------------------------------------------------------------
create table public.business_settings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  setting_key text not null check (setting_key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  setting_value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, setting_key)
);

create trigger business_settings_touch_updated_at
  before update on public.business_settings
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Invitations. Only a SHA-256 hash of the token is stored; the raw token is
-- returned once to the inviter and travels only in the invite link.
-- -----------------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id uuid not null,
  department_id uuid,
  token_hash text not null unique,
  status public.invitation_status not null default 'pending',
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (business_id, role_id) references public.business_roles (business_id, id) on delete cascade,
  foreign key (business_id, department_id)
    references public.departments (business_id, id) on delete set null (department_id)
);

create unique index invitations_one_pending_per_email
  on public.invitations (business_id, email) where status = 'pending';
create index invitations_business_idx on public.invitations (business_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Platform admins (Super Admin app). Separate from every tenant role.
-- -----------------------------------------------------------------------------
create table public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  role text not null default 'super_admin' check (role in ('super_admin', 'support')),
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Authorization helpers used by RLS policies and RPCs
-- -----------------------------------------------------------------------------
create function private.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create function private.has_permission(p_business_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.business_roles r on r.id = m.role_id
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (r.key = 'owner' or p_permission = any (r.permissions))
  );
$$;

create function private.is_business_owner(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.business_roles r on r.id = m.role_id
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and r.key = 'owner'
  );
$$;

-- Permissions the current user holds in a business (owners hold all).
create function private.my_permissions(p_business_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when r.key = 'owner'
      then (select array_agg(c.key order by c.key) from public.permission_catalog c)
      else r.permissions end
    from public.memberships m
    join public.business_roles r on r.id = m.role_id
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  ), array[]::text[]);
$$;

-- True when the current user and p_user_id share at least one business.
create function private.shares_business(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.business_id = mine.business_id
    where mine.user_id = (select auth.uid())
      and mine.status = 'active'
      and theirs.user_id = p_user_id
  );
$$;

create function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins a
    where a.user_id = (select auth.uid()) and a.status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- Membership guard: no self-escalation, no granting more than you hold, owner
-- changes only by owners, and every business keeps at least one active owner.
-- Caller checks apply to client sessions (current_user = 'authenticated');
-- trusted RPCs run as the function owner and enforce their own rules.
-- -----------------------------------------------------------------------------
create function private.guard_membership()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_key text;
  v_new_key text;
  v_new_permissions text[];
begin
  if new.business_id <> old.business_id or new.user_id <> old.user_id then
    raise exception 'Membership identity cannot be changed' using errcode = '42501';
  end if;

  select key into v_old_key from public.business_roles where id = old.role_id;
  select key, permissions into v_new_key, v_new_permissions from public.business_roles where id = new.role_id;

  if current_user = 'authenticated' then
    if new.user_id = (select auth.uid()) and (new.role_id <> old.role_id or new.status <> old.status) then
      raise exception 'You cannot change your own role or status' using errcode = '42501';
    end if;
    if (v_old_key = 'owner' or v_new_key = 'owner') and not private.is_business_owner(new.business_id) then
      raise exception 'Only an owner can change owner access' using errcode = '42501';
    end if;
    if new.role_id <> old.role_id
       and not private.is_business_owner(new.business_id)
       and not (v_new_permissions <@ private.my_permissions(new.business_id)) then
      raise exception 'You cannot assign a role with permissions you do not hold' using errcode = '42501';
    end if;
  end if;

  if v_old_key = 'owner' and old.status = 'active'
     and (v_new_key <> 'owner' or new.status <> 'active') then
    -- Serialize owner changes per business so two owners cannot demote each other at once.
    perform 1 from public.businesses where id = new.business_id for update;
    if not exists (
      select 1 from public.memberships m
      join public.business_roles r on r.id = m.role_id
      where m.business_id = new.business_id and m.id <> new.id
        and m.status = 'active' and r.key = 'owner'
    ) then
      raise exception 'A business must keep at least one active owner' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger memberships_guard
  before update on public.memberships
  for each row execute function private.guard_membership();

-- profiles.last_business_id may only point at a business the user belongs to.
create function private.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.email <> old.email then
    if current_user = 'authenticated' then
      raise exception 'Profile identity cannot be changed here' using errcode = '42501';
    end if;
  end if;
  if new.last_business_id is not null
     and new.last_business_id is distinct from old.last_business_id
     and not exists (
       select 1 from public.memberships m
       where m.user_id = new.id and m.business_id = new.last_business_id and m.status = 'active'
     ) then
    raise exception 'Not a member of that business' using errcode = '42501';
  end if;
  new.full_name := btrim(new.full_name);
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function private.guard_profile();

-- -----------------------------------------------------------------------------
-- Auth hooks: a profile row for every auth user, email kept in sync.
-- -----------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(lower(new.email), ''),
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 120)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(lower(new.email), '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function private.handle_user_email_change();

-- Backfill profiles for users that existed before this migration.
insert into public.profiles (id, email, full_name)
select u.id, coalesce(lower(u.email), ''),
       left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(u.email, ''), '@', 1)), 120)
from auth.users u
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- RPCs (the only way to create businesses, memberships and invitations)
-- -----------------------------------------------------------------------------
create function public.create_business(
  p_name text,
  p_slug text,
  p_currency text default 'INR',
  p_timezone text default 'Asia/Kolkata'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_business uuid;
  v_owner_role uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  insert into public.businesses (name, slug, currency, timezone, created_by)
  values (p_name, lower(btrim(p_slug)), upper(btrim(p_currency)), btrim(p_timezone), v_user)
  returning id into v_business;

  insert into public.business_roles (business_id, key, name, description, permissions, is_system)
  values
    (v_business, 'owner', 'Owner', 'Complete access to the business.',
      (select array_agg(key) from public.permission_catalog), true),
    (v_business, 'manager', 'Manager', 'Runs teams: assigns and reviews work, approves permitted transactions.',
      private.default_role_permissions('manager'), true),
    (v_business, 'employee', 'Employee', 'Works on assigned tasks, submits expenses and stock operations.',
      private.default_role_permissions('employee'), true),
    (v_business, 'auditor', 'Auditor', 'Reviews financial and inventory records and records findings.',
      private.default_role_permissions('auditor'), true);

  select id into v_owner_role
  from public.business_roles where business_id = v_business and key = 'owner';

  insert into public.memberships (business_id, user_id, role_id, status)
  values (v_business, v_user, v_owner_role, 'active');

  update public.profiles set last_business_id = v_business where id = v_user;

  return v_business;
end;
$$;

create function public.create_invitation(
  p_business_id uuid,
  p_email text,
  p_role_id uuid,
  p_department_id uuid default null
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text := lower(btrim(p_email));
  v_role public.business_roles%rowtype;
  v_token text;
  v_invitation uuid;
  v_expires timestamptz := now() + interval '7 days';
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not private.has_permission(p_business_id, 'members.manage') then
    raise exception 'You do not have permission to invite employees' using errcode = '42501';
  end if;

  select * into v_role from public.business_roles where id = p_role_id and business_id = p_business_id;
  if not found then
    raise exception 'Role not found in this business' using errcode = '22023';
  end if;
  if not private.is_business_owner(p_business_id) then
    if v_role.key = 'owner' then
      raise exception 'Only an owner can invite another owner' using errcode = '42501';
    end if;
    if not (v_role.permissions <@ private.my_permissions(p_business_id)) then
      raise exception 'You cannot assign a role with permissions you do not hold' using errcode = '42501';
    end if;
  end if;

  if p_department_id is not null and not exists (
    select 1 from public.departments where id = p_department_id and business_id = p_business_id
  ) then
    raise exception 'Department not found in this business' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.memberships m
    join auth.users u on u.id = m.user_id
    where m.business_id = p_business_id and lower(u.email) = v_email and m.status = 'active'
  ) then
    raise exception 'This person is already a member of the business' using errcode = '23505';
  end if;

  -- A new invitation replaces any pending one for the same email.
  update public.invitations
  set status = 'revoked'
  where business_id = p_business_id and email = v_email and status = 'pending';

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.invitations (business_id, email, role_id, department_id, token_hash, invited_by, expires_at)
  values (
    p_business_id, v_email, p_role_id, p_department_id,
    encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_user, v_expires
  )
  returning id into v_invitation;

  return query select v_invitation, v_token, v_expires;
end;
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business uuid;
begin
  select business_id into v_business from public.invitations where id = p_invitation_id;
  if v_business is null or not private.has_permission(v_business, 'members.manage') then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;
  update public.invitations set status = 'revoked'
  where id = p_invitation_id and status = 'pending';
end;
$$;

-- Public preview of an invitation for the accept page. Requires the secret token.
create function public.get_invitation(p_token text)
returns table (business_name text, role_name text, email text, expires_at timestamptz, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.name, r.name, i.email, i.expires_at,
         case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status::text end
  from public.invitations i
  join public.businesses b on b.id = i.business_id
  join public.business_roles r on r.id = i.role_id
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

create function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text;
  v_inv public.invitations%rowtype;
  v_existing public.memberships%rowtype;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  select lower(email) into v_email from auth.users where id = v_user;

  select * into v_inv from public.invitations
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;

  if not found then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'This invitation has already been used or was revoked' using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '22023';
  end if;
  if v_email is distinct from v_inv.email then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  select * into v_existing from public.memberships
  where business_id = v_inv.business_id and user_id = v_user;

  if found and v_existing.status = 'active' then
    raise exception 'You are already a member of this business' using errcode = '23505';
  elsif found then
    update public.memberships
    set role_id = v_inv.role_id, department_id = v_inv.department_id, status = 'active', joined_at = now()
    where id = v_existing.id;
  else
    insert into public.memberships (business_id, user_id, role_id, department_id, status)
    values (v_inv.business_id, v_user, v_inv.role_id, v_inv.department_id, 'active');
  end if;

  update public.invitations
  set status = 'accepted', accepted_by = v_user, accepted_at = now()
  where id = v_inv.id;

  update public.profiles set last_business_id = v_inv.business_id where id = v_user;

  return v_inv.business_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges: nothing is executable by PUBLIC by default.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema private from public;
grant execute on function
  private.is_business_member(uuid),
  private.has_permission(uuid, text),
  private.is_business_owner(uuid),
  private.my_permissions(uuid),
  private.shares_business(uuid),
  private.is_platform_admin()
  to authenticated;

revoke execute on function public.create_business(text, text, text, text) from public, anon;
revoke execute on function public.create_invitation(uuid, text, uuid, uuid) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.get_invitation(text) from public;
grant execute on function public.create_business(text, text, text, text) to authenticated;
grant execute on function public.create_invitation(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.get_invitation(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Table privileges (explicit, regardless of project defaults) + RLS
-- -----------------------------------------------------------------------------
revoke all on
  public.permission_catalog, public.profiles, public.businesses, public.business_roles,
  public.departments, public.memberships, public.business_settings, public.invitations,
  public.platform_admins
  from anon, authenticated;

alter table public.permission_catalog enable row level security;
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_roles enable row level security;
alter table public.departments enable row level security;
alter table public.memberships enable row level security;
alter table public.business_settings enable row level security;
alter table public.invitations enable row level security;
alter table public.platform_admins enable row level security;

-- permission_catalog: readable by any signed-in user.
grant select on public.permission_catalog to authenticated;
create policy permission_catalog_read on public.permission_catalog
  for select to authenticated using (true);

-- profiles: yourself, and people you share a business with.
grant select on public.profiles to authenticated;
grant update (full_name, avatar_url, last_business_id) on public.profiles to authenticated;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_business(id));
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- businesses: members read; business.manage edits profile fields. Created via RPC.
grant select on public.businesses to authenticated;
grant update (name, logo_url, currency, timezone, address) on public.businesses to authenticated;
create policy businesses_select on public.businesses
  for select to authenticated
  using (private.is_business_member(id) or private.is_platform_admin());
create policy businesses_update on public.businesses
  for update to authenticated
  using (private.has_permission(id, 'business.manage'))
  with check (private.has_permission(id, 'business.manage'));

-- business_roles: members read; roles.manage writes (system-role rules in trigger).
grant select, delete on public.business_roles to authenticated;
grant insert (business_id, key, name, description, permissions) on public.business_roles to authenticated;
grant update (name, description, permissions) on public.business_roles to authenticated;
create policy business_roles_select on public.business_roles
  for select to authenticated using (private.is_business_member(business_id));
create policy business_roles_insert on public.business_roles
  for insert to authenticated with check (private.has_permission(business_id, 'roles.manage'));
create policy business_roles_update on public.business_roles
  for update to authenticated
  using (private.has_permission(business_id, 'roles.manage'))
  with check (private.has_permission(business_id, 'roles.manage'));
create policy business_roles_delete on public.business_roles
  for delete to authenticated using (private.has_permission(business_id, 'roles.manage'));

-- departments: members read; departments.manage writes.
grant select, delete on public.departments to authenticated;
grant insert (business_id, name, description) on public.departments to authenticated;
grant update (name, description) on public.departments to authenticated;
create policy departments_select on public.departments
  for select to authenticated using (private.is_business_member(business_id));
create policy departments_insert on public.departments
  for insert to authenticated with check (private.has_permission(business_id, 'departments.manage'));
create policy departments_update on public.departments
  for update to authenticated
  using (private.has_permission(business_id, 'departments.manage'))
  with check (private.has_permission(business_id, 'departments.manage'));
create policy departments_delete on public.departments
  for delete to authenticated using (private.has_permission(business_id, 'departments.manage'));

-- memberships: your own rows, or everyone's with members.view; members.manage edits.
grant select on public.memberships to authenticated;
grant update (role_id, department_id, status) on public.memberships to authenticated;
create policy memberships_select on public.memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or private.has_permission(business_id, 'members.view'));
create policy memberships_update on public.memberships
  for update to authenticated
  using (private.has_permission(business_id, 'members.manage'))
  with check (private.has_permission(business_id, 'members.manage'));

-- business_settings: members read; business.manage writes.
grant select, delete on public.business_settings to authenticated;
grant insert (business_id, setting_key, setting_value) on public.business_settings to authenticated;
grant update (setting_value) on public.business_settings to authenticated;
create policy business_settings_select on public.business_settings
  for select to authenticated using (private.is_business_member(business_id));
create policy business_settings_insert on public.business_settings
  for insert to authenticated with check (private.has_permission(business_id, 'business.manage'));
create policy business_settings_update on public.business_settings
  for update to authenticated
  using (private.has_permission(business_id, 'business.manage'))
  with check (private.has_permission(business_id, 'business.manage'));
create policy business_settings_delete on public.business_settings
  for delete to authenticated using (private.has_permission(business_id, 'business.manage'));

-- invitations: members.manage reads (never the token hash). Writes via RPC only.
grant select (id, business_id, email, role_id, department_id, status, invited_by, expires_at,
              accepted_by, accepted_at, created_at)
  on public.invitations to authenticated;
create policy invitations_select on public.invitations
  for select to authenticated using (private.has_permission(business_id, 'members.manage'));

-- platform_admins: a user can see only their own record. Managed by the platform only.
grant select on public.platform_admins to authenticated;
create policy platform_admins_select_self on public.platform_admins
  for select to authenticated using (user_id = (select auth.uid()));
