import { z } from "zod"

/**
 * Public (browser-safe) environment. Only NEXT_PUBLIC_* values belong here.
 * The service-role key is read exclusively in `src/lib/supabase/admin.ts`.
 *
 * Next.js inlines NEXT_PUBLIC_* at build time only when referenced literally,
 * so each variable is read by name rather than by iterating process.env.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
})

export type PublicEnv = z.infer<typeof publicEnvSchema>

export function readPublicEnv(
  source: Record<string, string | undefined> = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
): PublicEnv | null {
  const parsed = publicEnvSchema.safeParse(source)
  return parsed.success ? parsed.data : null
}

/** Throws a readable error when Supabase is not configured. */
export function requirePublicEnv(): PublicEnv {
  const env = readPublicEnv()
  if (!env) {
    throw new Error(
      "Supabase is not configured. Copy .env.example to .env.local and set " +
        "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    )
  }
  return env
}

export function isSupabaseConfigured(): boolean {
  return readPublicEnv() !== null
}
