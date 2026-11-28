import "server-only"

import { cache } from "react"

import type { ShellContext } from "@/components/shell/types"

/**
 * Loads everything the shell renders: the signed-in user, their active
 * memberships, the active business and recent notifications.
 *
 * Phase 1: authentication and the membership schema do not exist yet, so this
 * returns the signed-out state. Phase 2 replaces the body with Supabase queries
 * (auth.getUser → memberships → active business from a server-side cookie,
 * re-verified against memberships on every request).
 *
 * Wrapped in React `cache()` so the shell's streamed islands (switcher, account
 * area) share one lookup per request.
 */
export const getShellContext = cache(async (): Promise<ShellContext> => {
  return {
    user: null,
    businesses: [],
    activeBusinessId: null,
    notifications: [],
    unreadCount: 0,
  }
})
