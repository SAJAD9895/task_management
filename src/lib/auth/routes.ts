/** Route rules shared by proxy.ts and the auth flows. Pure — unit tested. */

/** Reachable without a session. */
export const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/auth/callback"] as const
/** Reachable with or without a session (invite preview). */
export const OPEN_PREFIXES = ["/invite/"] as const
/** Signed-in users are bounced away from these to the app. */
export const GUEST_ONLY_PATHS = ["/login", "/register", "/forgot-password"] as const

export const AFTER_SIGN_IN = "/dashboard"

export function isPublicPath(pathname: string): boolean {
  return (
    (PUBLIC_PATHS as readonly string[]).includes(pathname) ||
    OPEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  )
}

export function isGuestOnlyPath(pathname: string): boolean {
  return (GUEST_ONLY_PATHS as readonly string[]).includes(pathname)
}

/**
 * Only same-origin relative paths are allowed as post-login destinations,
 * so `?next=` can never become an open redirect.
 */
export function safeNextPath(next: string | null | undefined, fallback: string = AFTER_SIGN_IN): string {
  if (!next) return fallback
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback
  if (/[\u0000-\u001f]/.test(next)) return fallback
  try {
    const url = new URL(next, "http://internal.invalid")
    if (url.origin !== "http://internal.invalid") return fallback
    return url.pathname + url.search + url.hash
  } catch {
    return fallback
  }
}
