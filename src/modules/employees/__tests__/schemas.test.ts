import { describe, expect, it } from "vitest"

import { can } from "@/config/permissions"
import { departmentSchema, inviteMemberSchema, roleKeyFromName, roleSchema } from "../schemas"

describe("roleKeyFromName", () => {
  it.each([
    ["Store Supervisor", "store_supervisor"],
    ["  Cash & Bank  ", "cash_bank"],
    ["2nd Shift Lead", "role_2nd_shift_lead"],
  ])("%s → %s", (name, key) => {
    expect(roleKeyFromName(name)).toBe(key)
    expect(roleKeyFromName(name)).toMatch(/^[a-z][a-z0-9_]{1,39}$/)
  })
})

describe("role and invite schemas", () => {
  it("rejects permissions that are not in the catalog", () => {
    expect(roleSchema.safeParse({ name: "Hacker", permissions: ["nuke.everything"] }).success).toBe(false)
  })

  it("normalises the invite email and an empty department", () => {
    const parsed = inviteMemberSchema.parse({
      email: " New.Person@Example.com ",
      roleId: "8f3a2c4e-1d2b-4c5a-9e6f-7a8b9c0d1e2f",
      departmentId: "",
    })
    expect(parsed).toMatchObject({ email: "new.person@example.com", departmentId: null })
  })
})

describe("can", () => {
  it("owners hold every permission; others only what their role lists", () => {
    expect(can({ roleKey: "owner", permissions: [] }, "audit.view")).toBe(true)
    expect(can({ roleKey: "employee", permissions: ["finance.create"] }, "finance.create")).toBe(true)
    expect(can({ roleKey: "employee", permissions: ["finance.create"] }, "finance.view")).toBe(false)
    expect(can({ roleKey: "manager", permissions: ["members.view"] }, ["roles.manage", "members.view"])).toBe(true)
    expect(can(null, "members.view")).toBe(false)
  })
})

describe("create-or-update schemas", () => {
  it.each([undefined, null])("treat a missing id (%s) as a new record", (id) => {
    expect(departmentSchema.parse({ id, name: "Warehouse", description: "" })).toEqual({
      id: undefined,
      name: "Warehouse",
      description: null,
    })
    expect(roleSchema.parse({ id, name: "Cashier", permissions: [] }).id).toBeUndefined()
  })
})
