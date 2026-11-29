-- =============================================================================
-- Live tenant-isolation smoke test for a real Supabase database.
--
-- SAFE TO RUN ON PRODUCTION: everything happens inside one transaction that is
-- ROLLED BACK at the end, so no users, businesses or audit rows are left behind.
-- Any failed assertion raises an exception and aborts.
--
--   psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/live-smoke.sql
-- =============================================================================
\set QUIET on
begin;

create temporary table smoke (k text primary key, v uuid) on commit drop;
grant all on smoke to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-00000000a11c', 'smoke.alice@example.invalid', '{"full_name":"Smoke Alice"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000000b0b', 'smoke.bob@example.invalid',   '{"full_name":"Smoke Bob"}',   'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000e3e3e', 'smoke.eve@example.invalid',   '{}',                          'authenticated', 'authenticated');

-- profiles created by the auth trigger
do $$ begin
  if (select count(*) from public.profiles where email like 'smoke.%@example.invalid') <> 3 then
    raise exception 'FAIL: profile trigger did not create profiles';
  end if;
end $$;

-- Alice creates Business A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000a11c","role":"authenticated"}', true);
insert into smoke select 'bizA', public.create_business('Smoke Alpha', 'smoke-alpha-' || substr(md5(random()::text), 1, 8));
insert into public.departments (business_id, name) select v, 'Alpha Ops' from smoke where k = 'bizA';

-- Bob creates Business B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000b0b","role":"authenticated"}', true);
insert into smoke select 'bizB', public.create_business('Smoke Beta', 'smoke-beta-' || substr(md5(random()::text), 1, 8));

-- Bob must see nothing of Business A
do $$
declare a uuid := (select v from smoke where k = 'bizA');
begin
  if exists (select 1 from public.businesses where id = a) then raise exception 'FAIL: bob sees business A'; end if;
  if exists (select 1 from public.departments where business_id = a) then raise exception 'FAIL: bob sees A departments'; end if;
  if exists (select 1 from public.memberships where business_id = a) then raise exception 'FAIL: bob sees A memberships'; end if;
  if exists (select 1 from public.business_roles where business_id = a) then raise exception 'FAIL: bob sees A roles'; end if;
  if exists (select 1 from public.audit_logs where business_id = a) then raise exception 'FAIL: bob sees A audit logs'; end if;
  if exists (select 1 from public.profiles where email = 'smoke.alice@example.invalid') then raise exception 'FAIL: bob sees alice profile'; end if;
  update public.businesses set name = 'Hijacked' where id = a;
  if found then raise exception 'FAIL: bob updated business A'; end if;
  begin
    insert into public.departments (business_id, name) values (a, 'Injected');
    raise exception 'FAIL: bob inserted into business A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Eve (no business) sees nothing at all
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000e3e3e","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.businesses) then raise exception 'FAIL: outsider sees businesses'; end if;
  if exists (select 1 from public.memberships) then raise exception 'FAIL: outsider sees memberships'; end if;
end $$;

-- Anonymous role cannot read tenant tables
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.businesses limit 1;
    raise exception 'FAIL: anon can read businesses';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Audit log is append-only even for the database owner
reset role;
do $$ begin
  begin
    delete from public.audit_logs where business_id = (select v from smoke where k = 'bizA');
    raise exception 'FAIL: audit log deletable';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo 'PASS: live tenant isolation, anon lockout and audit immutability'
rollback;
