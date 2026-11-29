// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

/**
 * Cross-tenant isolation: a member of Business A must see zero rows of Business B
 * and be unable to write to it, through every tenant-owned table.
 */
let db: PGlite
let alice: Actor
let bob: Actor
let bizA: string
let bizB: string

const TENANT_TABLES = ["business_roles", "departments", "memberships", "business_settings", "invitations", "audit_logs"]

beforeAll(async () => {
  db = await createTestDatabase()
  alice = await createUser(db, "alice", "Alice Owner")
  bob = await createUser(db, "bob", "Bob Owner")
  bizA = await createBusiness(db, alice, "Alpha Traders")
  bizB = await createBusiness(db, bob, "Beta Foods")

  // Give Business B data in every table.
  await as(db, bob, async (tx) => {
    await tx.query("insert into public.departments (business_id, name) values ($1, 'Warehouse')", [bizB])
    await tx.query(
      "insert into public.business_settings (business_id, setting_key, setting_value) values ($1, 'week_start', '1')",
      [bizB],
    )
    const role = await rows<{ id: string }>(
      tx,
      "select id from public.business_roles where business_id = $1 and key = 'employee'",
      [bizB],
    )
    await tx.query("select public.create_invitation($1, 'someone@example.test', $2)", [bizB, role[0]!.id])
  })
}, 60_000)

describe("tenant isolation", () => {
  it("each owner sees only their own business", async () => {
    const seen = await as(db, alice, (tx) => rows<{ id: string }>(tx, "select id from public.businesses"))
    expect(seen.map((r) => r.id)).toEqual([bizA])
  })

  it.each(TENANT_TABLES)("a member of A sees no %s rows of B", async (table) => {
    const seen = await as(db, alice, (tx) =>
      rows<{ n: number }>(tx, `select count(*)::int as n from public.${table} where business_id = $1`, [bizB]),
    )
    expect(seen[0]!.n).toBe(0)
  })

  it("B's data really exists (the zero counts above are not vacuous)", async () => {
    const seen = await as(db, bob, (tx) =>
      rows<{ n: number }>(tx, "select count(*)::int as n from public.departments where business_id = $1", [bizB]),
    )
    expect(seen[0]!.n).toBe(1)
  })

  it("profiles of people in other businesses are hidden", async () => {
    const seen = await as(db, alice, (tx) =>
      rows<{ id: string }>(tx, "select id from public.profiles where id = $1", [bob.id]),
    )
    expect(seen).toHaveLength(0)
  })

  it("cannot update another business", async () => {
    const changed = await as(db, alice, (tx) =>
      rows<{ id: string }>(tx, "update public.businesses set name = 'Hijacked' where id = $1 returning id", [bizB]),
    )
    expect(changed).toHaveLength(0)
  })

  it("cannot insert rows into another business", async () => {
    await expect(
      as(db, alice, (tx) =>
        tx.query("insert into public.departments (business_id, name) values ($1, 'Injected')", [bizB]),
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(
      as(db, alice, (tx) =>
        tx.query(
          "insert into public.business_settings (business_id, setting_key, setting_value) values ($1, 'x', '1')",
          [bizB],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it("cannot invite people into another business", async () => {
    const role = (
      await db.query<{ id: string }>("select id from public.business_roles where business_id = $1 and key = 'owner'", [
        bizB,
      ])
    ).rows[0]!.id
    await expect(
      as(db, alice, (tx) => tx.query("select public.create_invitation($1, 'alice2@example.test', $2)", [bizB, role])),
    ).rejects.toThrow(/permission/)
  })

  it("cannot read or write membership rows of another business", async () => {
    const changed = await as(db, alice, (tx) =>
      rows<{ id: string }>(
        tx,
        "update public.memberships set status = 'suspended' where business_id = $1 returning id",
        [bizB],
      ),
    )
    expect(changed).toHaveLength(0)
  })

  it("cannot attach a role from another business to a membership", async () => {
    const foreignRole = (
      await db.query<{ id: string }>("select id from public.business_roles where business_id = $1 and key = 'owner'", [
        bizB,
      ])
    ).rows[0]!.id
    await expect(
      as(db, alice, (tx) =>
        tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
          foreignRole,
          bizA,
          alice.id,
        ]),
      ),
    ).rejects.toThrow()
  })

  it("cannot point last_business_id at a business they do not belong to", async () => {
    await expect(
      as(db, alice, (tx) =>
        tx.query("update public.profiles set last_business_id = $1 where id = $2", [bizB, alice.id]),
      ),
    ).rejects.toThrow(/Not a member/)
  })
})

describe("anonymous access", () => {
  it.each(["businesses", "profiles", ...TENANT_TABLES, "platform_admins", "permission_catalog"])(
    "anon cannot read %s",
    async (table) => {
      await expect(as(db, null, (tx) => tx.query(`select * from public.${table} limit 1`))).rejects.toThrow(
        /permission denied/,
      )
    },
  )

  it("anon cannot create a business", async () => {
    await expect(as(db, null, (tx) => tx.query("select public.create_business('X Corp', 'x-corp')"))).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe("direct writes that must go through RPCs", () => {
  it("clients cannot insert businesses or memberships directly", async () => {
    await expect(
      as(db, alice, (tx) => tx.query("insert into public.businesses (name, slug) values ('Sneaky', 'sneaky-co')")),
    ).rejects.toThrow(/permission denied/)
    await expect(
      as(db, alice, (tx) =>
        tx.query(
          "insert into public.memberships (business_id, user_id, role_id) select $1, $2, id from public.business_roles where business_id = $1 limit 1",
          [bizA, bob.id],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it("clients cannot change a business slug or status", async () => {
    await expect(
      as(db, alice, (tx) => tx.query("update public.businesses set status = 'closed' where id = $1", [bizA])),
    ).rejects.toThrow(/permission denied/)
  })

  it("clients cannot read invitation token hashes", async () => {
    await expect(as(db, bob, (tx) => tx.query("select token_hash from public.invitations"))).rejects.toThrow(
      /permission denied/,
    )
  })
})
