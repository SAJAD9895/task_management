import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { AFTER_SIGN_IN, isGuestOnlyPath, isPublicPath } from "@/lib/auth/routes"
import { readPublicEnv } from "@/lib/env"
import type { Database } from "./database.types"

/**
 * Runs on every matched request:
 *  1. tags the request with an x-request-id (audit correlation),
 *  2. refreshes the Supabase session cookies,
 *  3. performs the *optimistic* redirect: no session → /login, session on a
 *     guest-only page → the app. Real authorization happens in the DAL and RLS.
 */
export async function updateSession(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  if (!requestHeaders.get("x-request-id")) requestHeaders.set("x-request-id", crypto.randomUUID())

  const env = readPublicEnv()
  let response = NextResponse.next({ request: { headers: requestHeaders } })

  // Not configured yet: let pages render their setup notice.
  if (!env) return response

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
          response = NextResponse.next({ request: { headers: requestHeaders } })
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        },
      },
    },
  )

  // Do not run code between createServerClient and getClaims (session refresh).
  const { data } = await supabase.auth.getClaims()
  const signedIn = Boolean(data?.claims?.sub)
  const { pathname, search } = request.nextUrl

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone()
    const [p, q] = path.split("?")
    url.pathname = p ?? "/"
    url.search = q ? `?${q}` : ""
    const redirect = NextResponse.redirect(url)
    // Keep any refreshed session cookies on the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
    return redirect
  }

  if (!signedIn && !isPublicPath(pathname)) {
    return redirectTo(`/login?next=${encodeURIComponent(pathname + search)}`)
  }
  if (signedIn && isGuestOnlyPath(pathname)) {
    return redirectTo(AFTER_SIGN_IN)
  }
  return response
}
