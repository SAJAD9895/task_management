import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { PGlite, type Transaction } from "@electric-sql/pglite"

/**
 * In-process Postgres (PGlite) with the slice of Supabase the migrations rely on:
 * `anon` / `authenticated` / `service_role` roles, the `auth` schema with
 * `auth.users` and `auth.uid()`, and Supabase's current default privileges (so our
 * explicit GRANTs and REVOKEs are what's actually being tested). Then every migration in
 * supabase/migrations is applied in order — the same files that go to Supabase.
 */
const SUPABASE_SHIM = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
  $$;

  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  -- Mirror current Supabase defaults (verified on the live project): new tables give the
  -- API roles only TRUNCATE/REFERENCES/TRIGGER, and functions are not executable by PUBLIC.
  -- Every real privilege must therefore be granted explicitly by our migrations.
  alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated, service_role;
  alter default privileges in schema public revoke execute on functions from public;
`

const MIGRATIONS_DIR = join(__dirname, "..", "..", "migrations")

export async function createTestDatabase(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(SUPABASE_SHIM)
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"))
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`)
    }
  }
  return db
}

export type Actor = { id: string; email: string }

let counter = 0
export async function createUser(db: PGlite, label = "user", fullName?: string): Promise<Actor> {
  counter += 1
  const email = `${label}.${counter}.${Date.now()}@example.test`
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify(fullName ? { full_name: fullName } : {})],
  )
  return { id: rows[0]!.id, email }
}

/**
 * Run `fn` as a signed-in Supabase user (role `authenticated`, JWT sub = user id),
 * or as the anonymous role when `actor` is null. Each call is its own transaction;
 * a thrown error rolls it back, exactly like a failed PostgREST request.
 */
export async function as<T>(db: PGlite, actor: Actor | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    if (actor) {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: actor.id, role: "authenticated" }),
      ])
      await tx.exec("set local role authenticated")
    } else {
      await tx.query("select set_config('request.jwt.claims', '', true)")
      await tx.exec("set local role anon")
    }
    return fn(tx)
  })
}

export async function rows<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows
}

/** Create a business as `owner` through the real RPC. */
export async function createBusiness(db: PGlite, owner: Actor, name = "Test Business"): Promise<string> {
  counter += 1
  const slug = `biz-${counter}-${Math.random().toString(36).slice(2, 8)}`
  return as(db, owner, async (tx) => {
    const r = await rows<{ id: string }>(tx, "select public.create_business($1, $2) as id", [name, slug])
    return r[0]!.id
  })
}

export async function roleId(db: PGlite, businessId: string, key: string): Promise<string> {
  const { rows: r } = await db.query<{ id: string }>(
    "select id from public.business_roles where business_id = $1 and key = $2",
    [businessId, key],
  )
  if (!r[0]) throw new Error(`role ${key} not found`)
  return r[0].id
}

/** Invite + accept, through the real RPCs, so `member` joins `businessId` with `roleKey`. */
export async function addMember(db: PGlite, owner: Actor, businessId: string, member: Actor, roleKey: string) {
  const role = await roleId(db, businessId, roleKey)
  const token = await as(db, owner, async (tx) => {
    const r = await rows<{ token: string }>(tx, "select token from public.create_invitation($1, $2, $3)", [
      businessId,
      member.email,
      role,
    ])
    return r[0]!.token
  })
  await as(db, member, (tx) => tx.query("select public.accept_invitation($1)", [token]))
  return token
}

/** Run `fn` as the service role (server-only key: bypasses RLS, still needs grants). */
export async function asServiceRole<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role")
    return fn(tx)
  })
}
