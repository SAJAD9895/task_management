"use client"

import { createBrowserClient } from "@supabase/ssr"
import { requirePublicEnv } from "@/lib/env"

/**
 * Browser Supabase client. Uses the publishable (anon) key only; every query
 * is subject to Row Level Security.
 */
export function createClient() {
  const env = requirePublicEnv()
  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
}
