import "server-only"

import { createClient } from "@/lib/supabase/server"
import { businessPreferencesSchema, DEFAULT_PREFERENCES, type BusinessPreferences } from "../schemas"

/** Stored settings merged over defaults; unknown or invalid stored values fall back to defaults. */
export async function getBusinessPreferences(businessId: string): Promise<BusinessPreferences> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("business_settings")
    .select("setting_key, setting_value")
    .eq("business_id", businessId)
    .in("setting_key", Object.keys(DEFAULT_PREFERENCES))
  const stored = Object.fromEntries((data ?? []).map((r) => [r.setting_key, r.setting_value]))
  const parsed = businessPreferencesSchema.safeParse({ ...DEFAULT_PREFERENCES, ...stored })
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES
}
