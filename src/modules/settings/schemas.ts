import { z } from "zod"

import { nullableText } from "@/lib/validation"
import { currencySchema, timezoneSchema } from "@/modules/businesses/schemas"

export const businessProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter the business name").max(120),
  currency: currencySchema,
  timezone: timezoneSchema,
  address: nullableText(500),
})

/** Business preferences stored as key/value rows in business_settings. */
export const businessPreferencesSchema = z.object({
  week_start: z.enum(["monday", "sunday", "saturday"]),
  fiscal_year_start_month: z.coerce.number().int().min(1).max(12),
  date_format: z.enum(["d MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"]),
})

export type BusinessPreferences = z.output<typeof businessPreferencesSchema>

export const DEFAULT_PREFERENCES: BusinessPreferences = {
  week_start: "monday",
  fiscal_year_start_month: 4,
  date_format: "d MMM yyyy",
}

export const userProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
})
