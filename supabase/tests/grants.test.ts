// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { asServiceRole, createBusiness, createTestDatabase, createUser } from "./helpers/db"

let db: PGlite
beforeAll(async () => {
  db = await createTestDatabase()
  const owner = await createUser(db, "owner")
  await createBusiness(db, owner, "Grants Co")
}, 60_000)

const TABLES = [
  "permission_catalog",
  "profiles",
  "businesses",
  "business_roles",
  "departments",
  "memberships",
  "business_settings",
  "invitations",
  "platform_admins",
  "audit_logs",
]

describe("explicit privileges", () => {
  it.each(TABLES)("service_role can read %s", async (table) => {
    await expect(asServiceRole(db, (tx) => tx.query(`select * from public.${table} limit 1`))).resolves.toBeTruthy()
  })

  it("service_role can manage platform admins but cannot alter audit logs", async () => {
    const user = await createUser(db, "admin")
    await asServiceRole(db, (tx) => tx.query("insert into public.platform_admins (user_id) values ($1)", [user.id]))
    await expect(asServiceRole(db, (tx) => tx.query("delete from public.audit_logs"))).rejects.toThrow(
      /permission denied|append-only/,
    )
  })

  it("no API role except the owner has TRUNCATE on any public table", async () => {
    const { rows: grants } = await db.query<{ grantee: string; table_name: string }>(
      `select grantee, table_name from information_schema.role_table_grants
       where table_schema = 'public' and privilege_type = 'TRUNCATE' and grantee in ('anon', 'authenticated')`,
    )
    expect(grants).toEqual([])
  })

  it("anonymous users can call only the invitation preview; every RPC is open to signed-in users and the service role", async () => {
    const { rows: fns } = await db.query<{ fn: string; anon: boolean; auth: boolean; service: boolean }>(
      `select p.proname as fn,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              has_function_privilege('service_role', p.oid, 'EXECUTE') as service
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' order by 1`,
    )
    expect(fns.filter((f) => f.anon).map((f) => f.fn)).toEqual(["get_invitation"])
    expect(fns.filter((f) => !f.auth || !f.service)).toEqual([])
  })

  it("no private helper is executable by anonymous users", async () => {
    const { rows } = await db.query<{ fn: string }>(
      `select p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE')`,
    )
    expect(rows).toEqual([])
  })
})
