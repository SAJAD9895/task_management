import { z } from "zod"

import { PERMISSIONS, type Permission } from "@/config/permissions"
import { emailAddress, nullableText } from "@/lib/validation"

const optionalId = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v ? v : null))

export const inviteMemberSchema = z.object({
  email: emailAddress,
  roleId: z.uuid("Choose a role"),
  departmentId: optionalId,
})

export const updateMemberSchema = z.object({
  membershipId: z.uuid(),
  roleId: z.uuid("Choose a role"),
  departmentId: optionalId,
})

export const memberStatusSchema = z.object({
  membershipId: z.uuid(),
  status: z.enum(["active", "suspended"]),
})

/** Optional record id for create-or-update forms; forms may send undefined or null for "new". */
const recordId = z
  .uuid()
  .nullish()
  .transform((v) => v ?? undefined)

export const departmentSchema = z.object({
  id: recordId,
  name: z.string().trim().min(2, "Enter a department name").max(80),
  description: nullableText(300),
})

const permissionKeys = PERMISSIONS.map((p) => p.key) as [Permission, ...Permission[]]

export const roleSchema = z.object({
  id: recordId,
  name: z.string().trim().min(2, "Enter a role name").max(60),
  description: nullableText(300),
  permissions: z.array(z.enum(permissionKeys)),
})

/** "Store Supervisor" → "store_supervisor" (matches the DB role key constraint). */
export function roleKeyFromName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
  const key = /^[a-z]/.test(base) ? base : `role_${base}`
  return key.slice(0, 40).replace(/_+$/g, "") || "role"
}

export type InviteMemberInput = z.input<typeof inviteMemberSchema>
export type DepartmentInput = z.input<typeof departmentSchema>
export type RoleInput = z.input<typeof roleSchema>
