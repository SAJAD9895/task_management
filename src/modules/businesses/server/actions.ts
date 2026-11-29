"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import { dbErrorMessage, fail, validationFailure, type ActionResult } from "@/lib/actions"
import { ACTIVE_BUSINESS_COOKIE, getMemberships, requireUser } from "@/lib/auth/dal"
import { createClient } from "@/lib/supabase/server"
import { createBusinessSchema } from "../schemas"

const ONE_YEAR = 60 * 60 * 24 * 365

async function setActiveBusiness(businessId: string) {
  const store = await cookies()
  store.set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR,
  })
}

export async function createBusiness(input: unknown): Promise<ActionResult> {
  await requireUser()
  const parsed = createBusinessSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { data: businessId, error } = await supabase.rpc("create_business", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_currency: parsed.data.currency,
    p_timezone: parsed.data.timezone,
  })
  if (error || !businessId) {
    if (error?.code === "23505") {
      return fail("That web address is already taken.", { slug: ["That web address is already taken. Try another."] })
    }
    return fail(dbErrorMessage(error, "We couldn't create the business. Please try again."))
  }

  await setActiveBusiness(businessId)
  redirect("/dashboard")
}

/**
 * Switch the active business. The id comes from the browser, so it is only
 * accepted if it matches one of the user's active memberships (read via RLS).
 */
export async function switchBusiness(businessId: string): Promise<ActionResult> {
  const user = await requireUser()
  const id = z.uuid().safeParse(businessId)
  if (!id.success) return fail("Unknown business.")

  const memberships = await getMemberships()
  if (!memberships.some((m) => m.business.id === id.data)) return fail("You are not a member of that business.")

  await setActiveBusiness(id.data)
  const supabase = await createClient()
  await supabase.from("profiles").update({ last_business_id: id.data }).eq("id", user.id)
  redirect("/dashboard")
}

const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/, "Invalid invitation link.")

/** Accept an invitation for the signed-in user; the database checks email, expiry and single use. */
export async function acceptInvitation(token: string): Promise<ActionResult> {
  await requireUser()
  const parsed = tokenSchema.safeParse(token)
  if (!parsed.success) return fail("This invitation link is invalid.")

  const supabase = await createClient()
  const { data: businessId, error } = await supabase.rpc("accept_invitation", { p_token: parsed.data })
  if (error || !businessId) return fail(dbErrorMessage(error, "We couldn't accept the invitation."))

  await setActiveBusiness(businessId)
  redirect("/dashboard")
}
