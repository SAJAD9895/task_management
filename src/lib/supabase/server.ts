import "server-only"

import { createServerClient } from "@supabase/ssr"
import { cookies, headers } from "next/headers"
import { connection } from "next/server"

import { requirePublicEnv } from "@/lib/env"
import type { Database } from "./database.types"

/**
 * Server Supabase client bound to the caller's session cookies.
 * Queries run as the signed-in user, so RLS applies. Create one per request.
 *
 * The request correlation id set by proxy.ts is forwarded as `x-request-id`;
 * PostgREST exposes it to the database, where audit triggers record it.
 */
export async function createClient() {
  // Supabase reads the clock (session expiry) and the network. Under Cache Components /
  // Partial Prefetching that is not allowed during a (runtime) prerender, so mark every
  // Supabase-backed render as request-time work.
  await connection()
  const env = requirePublicEnv()
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
  const requestId = headerStore.get("x-request-id") ?? crypto.randomUUID()

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { "x-request-id": requestId } },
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
          // Server Components cannot set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  })
}
