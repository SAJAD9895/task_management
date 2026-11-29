import "server-only"

import { PERMISSIONS, type Permission } from "@/config/permissions"
import { createClient } from "@/lib/supabase/server"

/** Read models for the Employees module. All queries run as the user (RLS applies). */

export type MemberRow = {
  membershipId: string
  userId: string
  fullName: string
  email: string
  status: "active" | "suspended"
  joinedAt: string
  role: { id: string; key: string; name: string }
  department: { id: string; name: string } | null
}

export async function listMembers(businessId: string): Promise<MemberRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("memberships")
    .select(
      `id, user_id, status, joined_at,
       profile:profiles!memberships_user_id_profiles_fkey (full_name, email),
       role:business_roles!memberships_business_id_role_id_fkey (id, key, name),
       department:departments!memberships_business_id_department_id_fkey (id, name)`,
    )
    .eq("business_id", businessId)
    .order("joined_at", { ascending: true })
  if (error) throw new Error(`Could not load employees: ${error.message}`)

  return (data ?? []).map((m) => ({
    membershipId: m.id,
    userId: m.user_id,
    fullName: m.profile?.full_name || m.profile?.email || "Unknown",
    email: m.profile?.email ?? "",
    status: m.status,
    joinedAt: m.joined_at,
    role: { id: m.role?.id ?? "", key: m.role?.key ?? "", name: m.role?.name ?? "—" },
    department: m.department ? { id: m.department.id, name: m.department.name } : null,
  }))
}

export type InvitationRow = {
  id: string
  email: string
  roleName: string
  departmentName: string | null
  expiresAt: string
  createdAt: string
}

export async function listPendingInvitations(businessId: string): Promise<InvitationRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("invitations")
    .select(
      `id, email, expires_at, created_at,
       role:business_roles!invitations_business_id_role_id_fkey (name),
       department:departments!invitations_business_id_department_id_fkey (name)`,
    )
    .eq("business_id", businessId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
  if (error) throw new Error(`Could not load invitations: ${error.message}`)
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    roleName: i.role?.name ?? "—",
    departmentName: i.department?.name ?? null,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
  }))
}

export type DepartmentRow = { id: string; name: string; description: string | null; memberCount: number }

export async function listDepartments(businessId: string): Promise<DepartmentRow[]> {
  const supabase = await createClient()
  const [{ data: departments, error }, { data: members }] = await Promise.all([
    supabase.from("departments").select("id, name, description").eq("business_id", businessId).order("name"),
    supabase.from("memberships").select("department_id").eq("business_id", businessId).eq("status", "active"),
  ])
  if (error) throw new Error(`Could not load departments: ${error.message}`)
  const counts = new Map<string, number>()
  for (const m of members ?? [])
    if (m.department_id) counts.set(m.department_id, (counts.get(m.department_id) ?? 0) + 1)
  return (departments ?? []).map((d) => ({ ...d, memberCount: counts.get(d.id) ?? 0 }))
}

export type RoleRow = {
  id: string
  key: string
  name: string
  description: string | null
  permissions: Permission[]
  isSystem: boolean
}

const ROLE_ORDER = ["owner", "manager", "employee", "auditor"]

export async function listRoles(businessId: string): Promise<RoleRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("business_roles")
    .select("id, key, name, description, permissions, is_system")
    .eq("business_id", businessId)
  if (error) throw new Error(`Could not load roles: ${error.message}`)
  const all = PERMISSIONS.map((p) => p.key)
  return (data ?? [])
    .map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      permissions: (r.key === "owner" ? all : r.permissions) as Permission[],
      isSystem: r.is_system,
    }))
    .sort((a, b) => {
      const ai = ROLE_ORDER.indexOf(a.key)
      const bi = ROLE_ORDER.indexOf(b.key)
      if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
      return a.name.localeCompare(b.name)
    })
}
