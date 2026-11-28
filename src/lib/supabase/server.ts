import "server-only"

import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { requirePublicEnv } from "@/lib/env"

/**
 * Server Supabase client bound to the caller's session cookies.
 * Queries run as the signed-in user, so RLS applies. Create one per request.
 */
export async function createClient() {
  const env = requirePublicEnv()
  const cookieStore = await cookies()

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Session refresh happens in proxy.ts (Phase 2), so this is safe to ignore.
        }
      },
    },
  })
}
