import type { PostgrestError } from "@supabase/supabase-js"
import type { z } from "zod"

/**
 * Uniform result for Server Actions. Actions never throw for expected failures
 * (validation, permission, conflicts); they return a message the UI can show.
 */
export type ActionResult<T = undefined> =
  { ok: true; data: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> }

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message }
}

export function fail(error: string, fieldErrors?: Record<string, string[]>): ActionResult<never> {
  return { ok: false, error, fieldErrors }
}

export function validationFailure(error: z.ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form"
    ;(fieldErrors[key] ??= []).push(issue.message)
  }
  return fail("Please correct the highlighted fields.", fieldErrors)
}

export const FORBIDDEN_MESSAGE = "You don't have permission to do that."

/**
 * Translate database errors into messages safe to show users. Our own SQL raises
 * human-readable messages with specific SQLSTATEs; anything else is generic.
 */
export function dbErrorMessage(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!error) return fallback
  switch (error.code) {
    case "23505":
      return error.message.includes("duplicate key") ? "That already exists." : error.message
    case "42501":
      return error.message.startsWith("new row violates row-level security") ||
        error.message.startsWith("permission denied")
        ? FORBIDDEN_MESSAGE
        : error.message
    case "22023":
    case "P0002":
    case "P0001":
    case "28000":
      return error.message
    case "23503":
      return "This is still in use and can't be removed."
    default:
      return fallback
  }
}
