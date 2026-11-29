"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { fail, ok, type ActionResult } from "@/lib/actions"
import { requireBusiness, requireUser } from "@/lib/auth/dal"
import { createClient } from "@/lib/supabase/server"
import { NOTIFICATION_TYPES } from "../types"

export async function markNotificationsRead(ids?: string[]): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = z.array(z.uuid()).max(200).optional().safeParse(ids)
  if (!parsed.success) return fail("Invalid request.")
  const supabase = await createClient()
  await supabase.rpc("mark_notifications_read", { p_business_id: ctx.active.business.id, p_ids: parsed.data ?? undefined })
  revalidatePath("/", "layout")
  return ok(undefined)
}

const prefsSchema = z.record(z.enum(NOTIFICATION_TYPES.map((t) => t.type) as [string, ...string[]]), z.boolean())

export async function saveNotificationPreferences(input: unknown): Promise<ActionResult> {
  const user = await requireUser()
  const parsed = prefsSchema.safeParse(input)
  if (!parsed.success) return fail("Invalid preferences.")
  const supabase = await createClient()
  const rows = Object.entries(parsed.data).map(([notification_type, enabled]) => ({ user_id: user.id, notification_type, enabled }))
  const { error } = await supabase.from("notification_preferences").upsert(rows, { onConflict: "user_id,notification_type" })
  if (error) return fail("We couldn't save your preferences.")
  revalidatePath("/settings/notifications")
  return ok(undefined, "Preferences saved.")
}
