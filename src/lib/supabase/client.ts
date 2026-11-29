"use client"

import { createBrowserClient } from "@supabase/ssr"

import { requirePublicEnv } from "@/lib/env"
import type { Database } from "./database.types"

/** Browser Supabase client (publishable key only; every query is subject to RLS). */
export function createClient() {
  const env = requirePublicEnv()
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
}
