import { describe, expect, it } from "vitest"

import { readPublicEnv } from "@/lib/env"

describe("readPublicEnv", () => {
  it("returns null when Supabase is not configured", () => {
    expect(readPublicEnv({})).toBeNull()
  })

  it("parses a valid configuration and defaults the app URL", () => {
    const env = readPublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    })
    expect(env).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    })
  })

  it("never exposes the service-role key through the public env", () => {
    const env = readPublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      SUPABASE_SERVICE_ROLE_KEY: "secret",
    })
    expect(JSON.stringify(env)).not.toContain("secret")
  })
})
