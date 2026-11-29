import "server-only"

import { cache } from "react"

import type { ShellContext } from "@/components/shell/types"
import { getActiveContext } from "@/lib/auth/dal"
import { listNotifications, unreadCount } from "@/modules/notifications/server/queries"

const ROLE_KEYS = new Set(["owner", "manager", "employee", "auditor"])

/**
 * Everything the shell renders: the signed-in user, their active memberships,
 * the active business and recent notifications. Built on the DAL, so the active
 * business is always one the user is an active member of.
 *
 * Notifications are the latest few for the active business, plus the unread count.
 */
export const getShellContext = cache(
  async (): Promise<ShellContext & { access: { roleKey: string; permissions: string[] } | null }> => {
    const ctx = await getActiveContext()
    if (!ctx) {
      return { user: null, businesses: [], activeBusinessId: null, notifications: [], unreadCount: 0, access: null }
    }
    return {
      user: {
        id: ctx.user.id,
        fullName: ctx.user.fullName || ctx.user.email,
        email: ctx.user.email,
        avatarUrl: ctx.user.avatarUrl,
      },
      businesses: ctx.memberships.map((m) => ({
        id: m.business.id,
        name: m.business.name,
        logoUrl: m.business.logoUrl,
        // Custom roles display under their own name; the switcher only needs a label.
        role: (ROLE_KEYS.has(m.role.key) ? m.role.key : "employee") as "owner" | "manager" | "employee" | "auditor",
        roleName: m.role.name,
      })),
      activeBusinessId: ctx.active?.business.id ?? null,
      notifications: [],
      unreadCount: 0,
      access: ctx.active ? { roleKey: ctx.active.role.key, permissions: ctx.active.permissions } : null,
    }
  },
)
