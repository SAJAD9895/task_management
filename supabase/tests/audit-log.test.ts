// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor
let employee: Actor
let biz: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  employee = await createUser(db, "employee")
  biz = await createBusiness(db, owner, "Epsilon Labs")
  await addMember(db, owner, biz, employee, "employee")
}, 60_000)

describe("audit log", () => {
  it("records membership changes with actor and before/after data", async () => {
    await as(db, owner, (tx) =>
      tx.query("update public.memberships set status = 'suspended' where business_id = $1 and user_id = $2", [
        biz,
        employee.id,
      ]),
    )
    const logs = await as(db, owner, (tx) =>
      rows<{ actor_id: string; action: string; before_data: { status: string }; after_data: { status: string } }>(
        tx,
        "select actor_id, action, before_data, after_data from public.audit_logs where business_id = $1 and entity_type = 'memberships' and action = 'update'",
        [biz],
      ),
    )
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({
      actor_id: owner.id,
      before_data: { status: "active" },
      after_data: { status: "suspended" },
    })
  })

  it("never stores invitation token hashes", async () => {
    const leaked = await db.query(
      "select 1 from public.audit_logs where entity_type = 'invitations' and (after_data ? 'token_hash' or before_data ? 'token_hash')",
    )
    expect(leaked.rows).toHaveLength(0)
  })

  it("is hidden from users without audit.view", async () => {
    const seen = await as(db, employee, (tx) => rows(tx, "select id from public.audit_logs"))
    expect(seen).toHaveLength(0)
  })

  it("cannot be modified or deleted by clients", async () => {
    await expect(as(db, owner, (tx) => tx.query("update public.audit_logs set action = 'insert'"))).rejects.toThrow(
      /permission denied/,
    )
    await expect(as(db, owner, (tx) => tx.query("delete from public.audit_logs"))).rejects.toThrow(/permission denied/)
    await expect(
      as(db, owner, (tx) => tx.query("insert into public.audit_logs (action, entity_type) values ('insert', 'x')")),
    ).rejects.toThrow(/permission denied/)
  })

  it("cannot be modified or deleted even by the database owner", async () => {
    await expect(db.query("update public.audit_logs set action = 'insert'")).rejects.toThrow(/append-only/)
    await expect(db.query("delete from public.audit_logs")).rejects.toThrow(/append-only/)
    await expect(db.query("truncate public.audit_logs")).rejects.toThrow(/append-only/)
  })
})
