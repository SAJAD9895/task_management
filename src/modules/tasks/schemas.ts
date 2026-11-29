import { z } from "zod"

import { nullableText } from "@/lib/validation"

export const TASK_STATUSES = ["draft", "assigned", "in_progress", "in_review", "completed", "rejected", "cancelled"] as const
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const
export const RECURRENCES = ["none", "daily", "weekly", "monthly"] as const

const optionalId = z.union([z.uuid(), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null))
const optionalDate = z
  .union([z.iso.date(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v ? v : null))

export const taskSchema = z
  .object({
    id: z.uuid().nullish().transform((v) => v ?? undefined),
    title: z.string().trim().min(2, "Give the task a title").max(200),
    description: nullableText(5000),
    priority: z.enum(TASK_PRIORITIES),
    projectId: optionalId,
    departmentId: optionalId,
    startDate: optionalDate,
    dueDate: optionalDate,
    assignees: z.array(z.uuid()).max(20),
    checklist: z.array(z.string().trim().max(300)).max(50),
    recurrence: z.enum(RECURRENCES),
    requiresVerification: z.boolean(),
    dependsOn: z.array(z.uuid()).max(20),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, { message: "Due date must be on or after the start date", path: ["dueDate"] })
  .refine((v) => v.recurrence === "none" || v.dueDate, { message: "Recurring tasks need a due date", path: ["dueDate"] })

export const transitionSchema = z.object({
  taskId: z.uuid(),
  to: z.enum(TASK_STATUSES),
  note: nullableText(4000),
})

export const commentSchema = z.object({ taskId: z.uuid(), comment: z.string().trim().min(1, "Write a comment").max(4000) })

export const projectSchema = z.object({
  id: z.uuid().nullish().transform((v) => v ?? undefined),
  name: z.string().trim().min(2, "Name the project").max(120),
  description: nullableText(2000),
  status: z.enum(["active", "completed", "archived"]),
  startDate: optionalDate,
  dueDate: optionalDate,
})

export const attachmentSchema = z.object({
  taskId: z.uuid(),
  path: z.string().max(500),
  fileName: z.string().trim().min(1).max(255),
  size: z.number().int().min(1).max(26214400),
  contentType: z.string().max(120).nullish(),
})

export type TaskInput = z.input<typeof taskSchema>
