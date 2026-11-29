// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, roleId, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor
let manager: Actor
let employee: Actor
let auditor: Actor
let biz: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  employee = await createUser(db, "employee")
  auditor = await createUser(db, "auditor")
  biz = await createBusiness(db, owner, "Gamma Hardware")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, employee, "employee")
  await addMember(db, owner, biz, auditor, "auditor")
}, 60_000)

const memberCount = (actor: Actor) =>
  as(
    db,
    actor,
    async (tx) =>
      (
        await rows<{ n: number }>(tx, "select count(*)::int n from public.memberships where business_id = $1", [biz])
      )[0]!.n,
  )

describe("business creation", () => {
  it("seeds the four system roles and makes the creator the owner", async () => {
    const roles = await as(db, owner, (tx) =>
      rows<{ key: string; is_system: boolean }>(
        tx,
        "select key, is_system from public.business_roles where business_id = $1 order by key",
        [biz],
      ),
    )
    expect(roles.map((r) => r.key)).toEqual(["auditor", "employee", "manager", "owner"])
    expect(roles.every((r) => r.is_system)).toBe(true)
  })

  it("rejects invalid slugs, duplicate slugs and unknown time zones", async () => {
    const u = await createUser(db, "creator")
    await expect(as(db, u, (tx) => tx.query("select public.create_business('Bad', 'Not A Slug')"))).rejects.toThrow()
    await as(db, u, (tx) => tx.query("select public.create_business('First Co', 'dup-slug-co')"))
    await expect(
      as(db, u, (tx) => tx.query("select public.create_business('Second Co', 'dup-slug-co')")),
    ).rejects.toThrow(/duplicate/)
    await expect(
      as(db, u, (tx) => tx.query("select public.create_business('TZ Co', 'tz-co', 'INR', 'Mars/Olympus')")),
    ).rejects.toThrow(/time zone/)
  })
})

describe("role-based visibility", () => {
  it("owner, manager and auditor see all members; an employee sees only their own row", async () => {
    expect(await memberCount(owner)).toBe(4)
    expect(await memberCount(manager)).toBe(4)
    expect(await memberCount(auditor)).toBe(4)
    expect(await memberCount(employee)).toBe(1)
  })

  it("only members.manage holders see invitations", async () => {
    const asEmployee = await as(db, employee, (tx) =>
      rows(tx, "select id from public.invitations where business_id = $1", [biz]),
    )
    const asOwner = await as(db, owner, (tx) =>
      rows(tx, "select id from public.invitations where business_id = $1", [biz]),
    )
    expect(asEmployee).toHaveLength(0)
    expect(asOwner.length).toBeGreaterThan(0)
  })

  it("only business.manage holders can edit the business profile", async () => {
    const byManager = await as(db, manager, (tx) =>
      rows(tx, "update public.businesses set name = 'Renamed' where id = $1 returning id", [biz]),
    )
    expect(byManager).toHaveLength(0)
    const byOwner = await as(db, owner, (tx) =>
      rows(tx, "update public.businesses set address = 'MG Road' where id = $1 returning id", [biz]),
    )
    expect(byOwner).toHaveLength(1)
  })

  it("an employee cannot create departments; an owner can", async () => {
    await expect(
      as(db, employee, (tx) =>
        tx.query("insert into public.departments (business_id, name) values ($1, 'Sales')", [biz]),
      ),
    ).rejects.toThrow(/row-level security/)
    await as(db, owner, (tx) =>
      tx.query("insert into public.departments (business_id, name) values ($1, 'Sales')", [biz]),
    )
  })
})

describe("membership guards", () => {
  it("nobody can change their own role or status", async () => {
    const managerRole = await roleId(db, biz, "manager")
    await expect(
      as(db, owner, (tx) =>
        tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
          managerRole,
          biz,
          owner.id,
        ]),
      ),
    ).rejects.toThrow(/your own role/)
    await expect(
      as(db, owner, (tx) =>
        tx.query("update public.memberships set status = 'suspended' where business_id = $1 and user_id = $2", [
          biz,
          owner.id,
        ]),
      ),
    ).rejects.toThrow(/your own role/)
  })

  it("a non-owner cannot grant the owner role", async () => {
    // Temporarily give the manager members.manage.
    const managerRole = await roleId(db, biz, "manager")
    await as(db, owner, (tx) =>
      tx.query(
        "update public.business_roles set permissions = array_append(permissions, 'members.manage') where id = $1",
        [managerRole],
      ),
    )
    const ownerRole = await roleId(db, biz, "owner")
    await expect(
      as(db, manager, (tx) =>
        tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
          ownerRole,
          biz,
          employee.id,
        ]),
      ),
    ).rejects.toThrow(/Only an owner/)
  })

  it("a non-owner cannot assign a role carrying permissions they do not hold", async () => {
    const auditorRole = await roleId(db, biz, "auditor") // has audit.* which the manager lacks
    await expect(
      as(db, manager, (tx) =>
        tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
          auditorRole,
          biz,
          employee.id,
        ]),
      ),
    ).rejects.toThrow(/permissions you do not hold/)
  })

  it("the last active owner cannot be removed or demoted", async () => {
    const coOwner = await createUser(db, "coowner")
    await addMember(db, owner, biz, coOwner, "owner")
    const managerRole = await roleId(db, biz, "manager")
    // Demoting one of two owners works…
    await as(db, coOwner, (tx) =>
      tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
        managerRole,
        biz,
        owner.id,
      ]),
    )
    // …but now coOwner is the last owner; restore owner, then try suspending the last one.
    const ownerRole = await roleId(db, biz, "owner")
    await as(db, coOwner, (tx) =>
      tx.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
        ownerRole,
        biz,
        owner.id,
      ]),
    )
    await as(db, owner, (tx) =>
      tx.query("update public.memberships set status = 'suspended' where business_id = $1 and user_id = $2", [
        biz,
        coOwner.id,
      ]),
    )
    // Service-level attempt to demote the only remaining active owner must fail.
    await expect(
      db.query("update public.memberships set role_id = $1 where business_id = $2 and user_id = $3", [
        managerRole,
        biz,
        owner.id,
      ]),
    ).rejects.toThrow(/at least one active owner/)
  })

  it("a suspended member loses access immediately", async () => {
    const temp = await createUser(db, "temp")
    await addMember(db, owner, biz, temp, "employee")
    await as(db, owner, (tx) =>
      tx.query("update public.memberships set status = 'suspended' where business_id = $1 and user_id = $2", [
        biz,
        temp.id,
      ]),
    )
    const seen = await as(db, temp, (tx) => rows(tx, "select id from public.businesses where id = $1", [biz]))
    expect(seen).toHaveLength(0)
  })
})

describe("role guards", () => {
  it("the owner role and system role names cannot be changed; system roles cannot be deleted", async () => {
    const ownerRole = await roleId(db, biz, "owner")
    const employeeRole = await roleId(db, biz, "employee")
    await expect(
      as(db, owner, (tx) => tx.query("update public.business_roles set permissions = '{}' where id = $1", [ownerRole])),
    ).rejects.toThrow(/Owner role/)
    await expect(
      as(db, owner, (tx) => tx.query("update public.business_roles set name = 'Staff' where id = $1", [employeeRole])),
    ).rejects.toThrow(/renamed/)
    await expect(
      as(db, owner, (tx) => tx.query("delete from public.business_roles where id = $1", [employeeRole])),
    ).rejects.toThrow(/cannot be deleted/)
  })

  it("rejects unknown permissions and clients cannot mint system roles", async () => {
    await expect(
      as(db, owner, (tx) =>
        tx.query(
          "insert into public.business_roles (business_id, key, name, permissions) values ($1, 'custom', 'Custom', '{nuke.everything}')",
          [biz],
        ),
      ),
    ).rejects.toThrow(/Unknown permission/)
    await expect(
      as(db, owner, (tx) =>
        tx.query(
          "insert into public.business_roles (business_id, key, name, is_system) values ($1, 'fake', 'Fake', true)",
          [biz],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it("custom roles can be created with catalog permissions", async () => {
    const r = await as(db, owner, (tx) =>
      rows<{ permissions: string[] }>(
        tx,
        "insert into public.business_roles (business_id, key, name, permissions) values ($1, 'cashier', 'Cashier', '{finance.create,finance.create,finance.view}') returning permissions",
        [biz],
      ),
    )
    expect(r[0]!.permissions).toEqual(["finance.create", "finance.view"])
  })
})

describe("platform admin separation", () => {
  it("no tenant role grants platform admin, and users cannot make themselves admins", async () => {
    const r = await as(db, owner, (tx) => rows(tx, "select * from public.platform_admins"))
    expect(r).toHaveLength(0)
    await expect(
      as(db, owner, (tx) => tx.query("insert into public.platform_admins (user_id) values ($1)", [owner.id])),
    ).rejects.toThrow(/permission denied/)
  })
})
