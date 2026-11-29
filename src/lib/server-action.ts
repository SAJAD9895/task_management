import "server-only"

import { revalidatePath } from "next/cache"
import type { z } from "zod"

import { can, type Permission } from "@/config/permissions"
import { dbErrorMessage, fail, FORBIDDEN_MESSAGE, validationFailure, type ActionResult } from "@/lib/actions"
import { requireBusiness, type BusinessContext } from "@/lib/auth/dal"
import { createClient } from "@/lib/supabase/server"

type Supabase = Awaited<ReturnType<typeof createClient>>

type RunOptions<S extends z.ZodType> = {
  /** Holder of ANY of these may run the action. Omit for any active member. */
  permission?: Permission | Permission[]
  schema: S
  /** Paths to revalidate after success. */
  revalidate?: string[]
  /** Label used when recording refused attempts (e.g. "finance.reverse"). */
  area?: string
}

/**
 * The one way Server Actions touch the database:
 *  1. resolve the signed-in user and active business (never from the request body),
 *  2. check the permission (refusals are recorded for the unusual-activity rules),
 *  3. validate input with the shared Zod schema,
 *  4. run the handler as the user (RLS applies), translating database errors.
 */
export async function runAction<S extends z.ZodType, T>(
  options: RunOptions<S>,
  input: unknown,
  handler: (args: { data: z.output<S>; ctx: BusinessContext; supabase: Supabase; businessId: string }) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const ctx = await requireBusiness()
  const supabase = await createClient()
  const businessId = ctx.active.business.id

  if (options.permission && !can({ roleKey: ctx.active.role.key, permissions: ctx.active.permissions }, options.permission)) {
    await supabase.rpc("record_access_denied", { p_business_id: businessId, p_area: options.area ?? String(options.permission) })
    return fail(FORBIDDEN_MESSAGE)
  }

  const parsed = options.schema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  try {
    const result = await handler({ data: parsed.data, ctx, supabase, businessId })
    if (result.ok) for (const path of options.revalidate ?? []) revalidatePath(path)
    return result
  } catch (error) {
    // Redirects and other framework signals must propagate.
    if (error && typeof error === "object" && "digest" in error) throw error
    console.error("[action]", options.area ?? "", error)
    return fail("Something went wrong. Please try again.")
  }
}

/** Map a Supabase/PostgREST error (or none) to an ActionResult. */
export function fromDb<T>(error: { code: string; message: string } | null, data: T, fallback: string, message?: string): ActionResult<T> {
  if (error) return fail(dbErrorMessage(error, fallback))
  return { ok: true, data, message }
}
