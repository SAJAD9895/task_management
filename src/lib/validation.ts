import { z } from "zod"

/**
 * Reusable Zod building blocks shared by every module's schemas.
 */

/** Money as a decimal string with at most 2 places — matches NUMERIC(18,2). Never a float. */
export const moneyString = z
  .string()
  .trim()
  .regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter an amount like 1250 or 1250.50")
  .refine((v) => /[1-9]/.test(v), "Amount must be greater than zero")

export const requiredText = (label: string, max = 200) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`)

export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined))

export const emailAddress = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"))

export const uuid = z.uuid()

/**
 * Optional free text stored as NULL when blank. Accepts null as input too, so the
 * schema is idempotent: the client validates the form, the Server Action validates
 * the (already transformed) payload again with the same schema.
 */
export const nullableText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .nullish()
    .transform((v) => (v ? v : null))
