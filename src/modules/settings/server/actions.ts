"use server"

import { revalidatePath } from "next/cache"

import { dbErrorMessage, fail, FORBIDDEN_MESSAGE, ok, validationFailure, type ActionResult } from "@/lib/actions"
import { hasPermission, requireBusiness, requireUser } from "@/lib/auth/dal"
import { createClient } from "@/lib/supabase/server"
import { businessPreferencesSchema, businessProfileSchema, userProfileSchema } from "../schemas"

export async function updateBusinessProfile(input: unknown): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "business.manage")) return fail(FORBIDDEN_MESSAGE)
  const parsed = businessProfileSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("businesses")
    .update(parsed.data)
    .eq("id", ctx.active.business.id)
    .select("id")
  if (error) return fail(dbErrorMessage(error, "We couldn't save the business profile."))
  if (!data?.length) return fail(FORBIDDEN_MESSAGE)
  revalidatePath("/", "layout")
  return ok(undefined, "Business profile saved.")
}

export async function updateBusinessPreferences(input: unknown): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "business.manage")) return fail(FORBIDDEN_MESSAGE)
  const parsed = businessPreferencesSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const rows = Object.entries(parsed.data).map(([setting_key, setting_value]) => ({
    business_id: ctx.active.business.id,
    setting_key,
    setting_value,
  }))
  const { error } = await supabase.from("business_settings").upsert(rows, { onConflict: "business_id,setting_key" })
  if (error) return fail(dbErrorMessage(error, "We couldn't save the settings."))
  revalidatePath("/settings/business")
  return ok(undefined, "Settings saved.")
}

export async function updateMyProfile(input: unknown): Promise<ActionResult> {
  const user = await requireUser()
  const parsed = userProfileSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  const supabase = await createClient()
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", user.id)
  if (error) return fail(dbErrorMessage(error, "We couldn't save your profile."))
  revalidatePath("/", "layout")
  return ok(undefined, "Profile saved.")
}
