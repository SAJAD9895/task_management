import { z } from "zod"

import { nullableText } from "@/lib/validation"

export const actOnApprovalSchema = z.object({
  requestId: z.uuid(),
  action: z.enum(["approve", "reject", "request_changes"]),
  comment: nullableText(2000),
})

export const approvalRuleSchema = z
  .object({
    id: z.uuid().nullish().transform((v) => v ?? undefined),
    name: z.string().trim().min(2, "Name the rule").max(120),
    entityType: z.enum(["expense", "income", "transfer", "daily_closing", "stock_adjustment", "task_completion"]),
    minAmount: z.string().trim().regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter an amount like 0 or 5000"),
    maxAmount: z
      .string()
      .trim()
      .regex(/^(\d{1,16}(\.\d{1,2})?)?$/, "Enter an amount or leave blank")
      .nullish()
      .transform((v) => (v ? v : null)),
    steps: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,39}$/)).min(1, "Add at least one approval step").max(5),
    separationOfDuties: z.boolean(),
    isActive: z.boolean(),
  })
  .refine((v) => !v.maxAmount || Number(v.maxAmount) > Number(v.minAmount), {
    message: "The upper limit must be above the lower limit",
    path: ["maxAmount"],
  })
