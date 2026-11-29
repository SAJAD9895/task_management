"use server"

import { revalidatePath } from "next/cache"

import type { Permission } from "@/config/permissions"
import { dbErrorMessage, fail, FORBIDDEN_MESSAGE, ok, validationFailure, type ActionResult } from "@/lib/actions"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { readPublicEnv } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"
import {
  departmentSchema,
  inviteMemberSchema,
  memberStatusSchema,
  roleKeyFromName,
  roleSchema,
  updateMemberSchema,
} from "../schemas"

/**
 * Every action resolves the business from the server-side context — never from
 * the request body — checks the permission here, and relies on RLS as the
 * final authority.
 */
async function authorize(permission: Permission) {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, permission)) return null
  return ctx
}

// ---------------------------------------------------------------- invitations

export async function inviteMember(input: unknown): Promise<ActionResult<{ inviteUrl: string; email: string }>> {
  const ctx = await authorize("members.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const parsed = inviteMemberSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("create_invitation", {
    p_business_id: ctx.active.business.id,
    p_email: parsed.data.email,
    p_role_id: parsed.data.roleId,
    p_department_id: parsed.data.departmentId ?? undefined,
  })
  const invitation = data?.[0]
  if (error || !invitation) {
    if (error?.code === "23505") return fail(error.message, { email: [error.message] })
    return fail(dbErrorMessage(error, "We couldn't create the invitation."))
  }

  revalidatePath("/employees")
  const base = readPublicEnv()?.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  return ok({ inviteUrl: `${base}/invite/${invitation.token}`, email: parsed.data.email })
}

export async function revokeInvitation(invitationId: string): Promise<ActionResult> {
  const ctx = await authorize("members.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const supabase = await createClient()
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: invitationId })
  if (error) return fail(dbErrorMessage(error, "We couldn't revoke the invitation."))
  revalidatePath("/employees")
  return ok(undefined, "Invitation revoked.")
}

// ---------------------------------------------------------------- members

export async function updateMember(input: unknown): Promise<ActionResult> {
  const ctx = await authorize("members.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const parsed = updateMemberSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("memberships")
    .update({ role_id: parsed.data.roleId, department_id: parsed.data.departmentId })
    .eq("id", parsed.data.membershipId)
    .eq("business_id", ctx.active.business.id)
    .select("id")
  if (error) return fail(dbErrorMessage(error, "We couldn't update this employee."))
  if (!data?.length) return fail("Employee not found.")
  revalidatePath("/employees")
  return ok(undefined, "Employee updated.")
}

export async function setMemberStatus(input: unknown): Promise<ActionResult> {
  const ctx = await authorize("members.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const parsed = memberStatusSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("memberships")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.membershipId)
    .eq("business_id", ctx.active.business.id)
    .select("id")
  if (error) return fail(dbErrorMessage(error, "We couldn't change this employee's access."))
  if (!data?.length) return fail("Employee not found.")
  revalidatePath("/employees")
  return ok(undefined, parsed.data.status === "suspended" ? "Access suspended." : "Access restored.")
}

// ---------------------------------------------------------------- departments

export async function saveDepartment(input: unknown): Promise<ActionResult> {
  const ctx = await authorize("departments.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const parsed = departmentSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { id, name, description } = parsed.data
  const { error } = id
    ? await supabase
        .from("departments")
        .update({ name, description })
        .eq("id", id)
        .eq("business_id", ctx.active.business.id)
    : await supabase.from("departments").insert({ business_id: ctx.active.business.id, name, description })
  if (error) {
    if (error.code === "23505")
      return fail("A department with this name already exists.", { name: ["Name already in use"] })
    return fail(dbErrorMessage(error, "We couldn't save the department."))
  }
  revalidatePath("/employees/departments")
  return ok(undefined, id ? "Department updated." : "Department created.")
}

export async function deleteDepartment(departmentId: string): Promise<ActionResult> {
  const ctx = await authorize("departments.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("departments")
    .delete()
    .eq("id", departmentId)
    .eq("business_id", ctx.active.business.id)
    .select("id")
  if (error) return fail(dbErrorMessage(error, "We couldn't delete the department."))
  if (!data?.length) return fail("Department not found.")
  revalidatePath("/employees/departments")
  return ok(undefined, "Department deleted. Its employees are now unassigned.")
}

// ---------------------------------------------------------------- roles

export async function saveRole(input: unknown): Promise<ActionResult> {
  const ctx = await authorize("roles.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const parsed = roleSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { id, name, description, permissions } = parsed.data
  const { error } = id
    ? await supabase
        .from("business_roles")
        .update({ name, description, permissions })
        .eq("id", id)
        .eq("business_id", ctx.active.business.id)
    : await supabase
        .from("business_roles")
        .insert({ business_id: ctx.active.business.id, key: roleKeyFromName(name), name, description, permissions })
  if (error) {
    if (error.code === "23505") return fail("A role with this name already exists.", { name: ["Name already in use"] })
    return fail(dbErrorMessage(error, "We couldn't save the role."))
  }
  revalidatePath("/employees/roles")
  return ok(undefined, id ? "Role updated." : "Role created.")
}

export async function deleteRole(roleId: string): Promise<ActionResult> {
  const ctx = await authorize("roles.manage")
  if (!ctx) return fail(FORBIDDEN_MESSAGE)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("business_roles")
    .delete()
    .eq("id", roleId)
    .eq("business_id", ctx.active.business.id)
    .select("id")
  if (error) {
    if (error.code === "23503") return fail("Employees still have this role. Assign them another role first.")
    return fail(dbErrorMessage(error, "We couldn't delete the role."))
  }
  if (!data?.length) return fail("Role not found.")
  revalidatePath("/employees/roles")
  return ok(undefined, "Role deleted.")
}
