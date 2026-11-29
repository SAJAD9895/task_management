import "server-only"

import { createClient } from "@supabase/supabase-js"

import { requirePublicEnv } from "@/lib/env"
import type { Database } from "./database.types"

/**
 * Service-role client. BYPASSES Row Level Security.
 *
 * Use only in trusted server code for operations that cannot run as the user,
 * and always after an explicit authorization check. Not used by any Phase 2
 * flow — tenant operations go through RLS and SECURITY DEFINER RPCs instead.
 * The `server-only` import makes any client-side import a build error.
 */
export function createAdminClient() {
  const env = requirePublicEnv()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (server environment only).")
  }
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
