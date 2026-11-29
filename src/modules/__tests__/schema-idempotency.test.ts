import { describe, expect, it } from "vitest"
import type { z } from "zod"

import { newPasswordSchema, signInSchema, signUpSchema } from "@/modules/auth/schemas"
import { createBusinessSchema } from "@/modules/businesses/schemas"
import {
  departmentSchema,
  inviteMemberSchema,
  memberStatusSchema,
  roleSchema,
  updateMemberSchema,
} from "@/modules/employees/schemas"
import { businessPreferencesSchema, businessProfileSchema, userProfileSchema } from "@/modules/settings/schemas"

/**
 * Forms validate on the client, then the Server Action validates the already
 * transformed payload with the same schema. So every form schema must accept its
 * own output: parse(parse(x)) must succeed and change nothing.
 */
const ID = "8f3a2c4e-1d2b-4c5a-9e6f-7a8b9c0d1e2f"

const cases: [string, z.ZodType, unknown][] = [
  ["signIn", signInSchema, { email: "A@B.co", password: "x" }],
  ["signUp", signUpSchema, { fullName: " Asha Menon ", email: "a@b.co", password: "abcdefg1" }],
  ["newPassword", newPasswordSchema, { password: "abcdefg1", confirmPassword: "abcdefg1" }],
  [
    "createBusiness",
    createBusinessSchema,
    { name: "Acme", slug: "acme-co", currency: "INR", timezone: "Asia/Kolkata" },
  ],
  ["invite (no department)", inviteMemberSchema, { email: "x@y.co", roleId: ID, departmentId: "" }],
  ["updateMember", updateMemberSchema, { membershipId: ID, roleId: ID, departmentId: "" }],
  ["memberStatus", memberStatusSchema, { membershipId: ID, status: "suspended" }],
  ["department (new, blank description)", departmentSchema, { name: "Warehouse", description: "" }],
  ["department (edit)", departmentSchema, { id: ID, name: "Warehouse", description: " Stock " }],
  ["role (new)", roleSchema, { name: "Cashier", description: "", permissions: ["finance.create"] }],
  [
    "businessProfile (blank address)",
    businessProfileSchema,
    { name: "Acme", currency: "INR", timezone: "UTC", address: "" },
  ],
  [
    "preferences",
    businessPreferencesSchema,
    { week_start: "monday", fiscal_year_start_month: "4", date_format: "d MMM yyyy" },
  ],
  ["userProfile", userProfileSchema, { fullName: "Asha" }],
]

describe("form schemas are idempotent", () => {
  it.each(cases)("%s", (_name, schema, input) => {
    const once = schema.parse(input)
    // Simulate the Server Action boundary (undefined survives Flight serialization).
    const twice = schema.parse(once)
    expect(twice).toEqual(once)
  })
})
