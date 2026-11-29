import "server-only"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"

import { can, PERMISSIONS, type Permission } from "@/config/permissions"
import { isSupabaseConfigured } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"

/**
 * Data Access Layer: the one place that resolves who the user is and which
 * business they are acting in. Every page and Server Action goes through it.
 *
 * The active business comes from an httpOnly cookie but is NEVER trusted on its
 * own: it is matched against the user's active memberships (read through RLS)
 * on every request. RLS then enforces the same rules again in the database.
 */
export const ACTIVE_BUSINESS_COOKIE = "active_business"

export type CurrentUser = {
  id: string
  email: string
  fullName: string
  avatarUrl: string | null
  lastBusinessId: string | null
}

export type MembershipContext = {
  membershipId: string
  departmentId: string | null
  business: {
    id: string
    name: string
    slug: string
    logoUrl: string | null
    currency: string
    timezone: string
    address: string | null
  }
  role: { id: string; key: string; name: string }
  /** Effective permissions (owners hold all). */
  permissions: Permission[]
}

const ALL_PERMISSIONS = PERMISSIONS.map((p) => p.key)

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!isSupabaseConfigured()) return null
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims?.sub
  if (!userId) return null

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, last_business_id")
    .eq("id", userId)
    .maybeSingle()

  return {
    id: userId,
    email: profile?.email ?? (typeof data.claims.email === "string" ? data.claims.email : ""),
    fullName: profile?.full_name ?? "",
    avatarUrl: profile?.avatar_url ?? null,
    lastBusinessId: profile?.last_business_id ?? null,
  }
})

export const getMemberships = cache(async (): Promise<MembershipContext[]> => {
  const user = await getCurrentUser()
  if (!user) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("memberships")
    .select(
      `id, department_id,
       business:businesses!memberships_business_id_fkey (id, name, slug, logo_url, currency, timezone, address, status),
       role:business_roles!memberships_business_id_role_id_fkey (id, key, name, permissions)`,
    )
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true })

  if (error) throw new Error(`Could not load memberships: ${error.message}`)

  return (data ?? [])
    .filter((m) => m.business && m.role && m.business.status === "active")
    .map((m) => ({
      membershipId: m.id,
      departmentId: m.department_id,
      business: {
        id: m.business!.id,
        name: m.business!.name,
        slug: m.business!.slug,
        logoUrl: m.business!.logo_url,
        currency: m.business!.currency,
        timezone: m.business!.timezone,
        address: m.business!.address,
      },
      role: { id: m.role!.id, key: m.role!.key, name: m.role!.name },
      permissions: (m.role!.key === "owner" ? ALL_PERMISSIONS : m.role!.permissions) as Permission[],
    }))
})

export type ActiveContext = {
  user: CurrentUser
  memberships: MembershipContext[]
  active: MembershipContext | null
}

export const getActiveContext = cache(async (): Promise<ActiveContext | null> => {
  const user = await getCurrentUser()
  if (!user) return null
  const [memberships, cookieStore] = await Promise.all([getMemberships(), cookies()])
  const requested = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value
  const active =
    memberships.find((m) => m.business.id === requested) ??
    memberships.find((m) => m.business.id === user.lastBusinessId) ??
    memberships[0] ??
    null
  return { user, memberships, active }
})

/** Signed-in user or redirect to /login. */
export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login")
  return user
}

export type BusinessContext = ActiveContext & { active: MembershipContext }

/** Signed-in user with an active business, or redirect to login / onboarding. */
export async function requireBusiness(): Promise<BusinessContext> {
  const ctx = await getActiveContext()
  if (!ctx) redirect("/login")
  if (!ctx.active) redirect("/onboarding")
  return ctx as BusinessContext
}

export function hasPermission(
  ctx: { active: MembershipContext | null } | null,
  permission: Permission | readonly Permission[],
) {
  if (!ctx?.active) return false
  return can({ roleKey: ctx.active.role.key, permissions: ctx.active.permissions }, permission)
}

export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const user = await getCurrentUser()
  if (!user) return false
  const supabase = await createClient()
  const { data } = await supabase.from("platform_admins").select("id").eq("status", "active").maybeSingle()
  return Boolean(data)
})
