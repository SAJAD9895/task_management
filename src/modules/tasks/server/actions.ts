"use server"

import { z } from "zod"

import { fail, ok, type ActionResult } from "@/lib/actions"
import { fromDb, runAction } from "@/lib/server-action"
import { attachmentSchema, commentSchema, projectSchema, taskSchema, transitionSchema } from "../schemas"

const PATHS = ["/tasks", "/tasks/mine", "/tasks/team", "/tasks/calendar", "/dashboard"]

export async function saveTask(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction({ permission: "tasks.manage", schema: taskSchema, revalidate: PATHS, area: "tasks.manage" }, input, async ({ data, supabase, businessId }) => {
    if (data.id) {
      const { error } = await supabase
        .from("tasks")
        .update({
          title: data.title,
          description: data.description,
          priority: data.priority,
          project_id: data.projectId,
          department_id: data.departmentId,
          start_date: data.startDate,
          due_date: data.dueDate,
          recurrence: data.recurrence,
          requires_verification: data.requiresVerification,
        })
        .eq("id", data.id)
        .eq("business_id", businessId)
      if (error) return fromDb(error, { id: data.id }, "We couldn't save the task.")
      const { error: aErr } = await supabase.rpc("set_task_assignees", { p_task_id: data.id, p_assignees: data.assignees })
      return fromDb(aErr, { id: data.id }, "We couldn't update the assignees.", "Task saved.")
    }
    const { data: id, error } = await supabase.rpc("create_task", {
      p_business_id: businessId,
      p_title: data.title,
      p_description: data.description ?? undefined,
      p_priority: data.priority,
      p_project_id: data.projectId ?? undefined,
      p_department_id: data.departmentId ?? undefined,
      p_start_date: data.startDate ?? undefined,
      p_due_date: data.dueDate ?? undefined,
      p_assignees: data.assignees,
      p_checklist: data.checklist.filter(Boolean),
      p_recurrence: data.recurrence,
      p_requires_verification: data.requiresVerification,
      p_depends_on: data.dependsOn,
    })
    return fromDb(error, { id: id ?? "" }, "We couldn't create the task.", "Task created.")
  })
}

export async function transitionTask(input: unknown): Promise<ActionResult<{ status: string }>> {
  return runAction({ schema: transitionSchema, revalidate: PATHS }, input, async ({ data, supabase }) => {
    const { data: status, error } = await supabase.rpc("transition_task", { p_task_id: data.taskId, p_to: data.to, p_note: data.note ?? undefined })
    return fromDb(error, { status: status ?? data.to }, "We couldn't update the task.", "Task updated.")
  })
}

export async function toggleChecklistItem(itemId: string, completed: boolean): Promise<ActionResult> {
  return runAction({ schema: z.object({ itemId: z.uuid(), completed: z.boolean() }) }, { itemId, completed }, async ({ data, supabase }) => {
    const { error } = await supabase.rpc("toggle_checklist_item", { p_item_id: data.itemId, p_completed: data.completed })
    return fromDb(error, undefined, "We couldn't update the checklist.")
  })
}

export async function addChecklistItem(taskId: string, title: string): Promise<ActionResult> {
  return runAction(
    { permission: "tasks.manage", schema: z.object({ taskId: z.uuid(), title: z.string().trim().min(1).max(300) }) },
    { taskId, title },
    async ({ data, supabase, businessId }) => {
      const { error } = await supabase.from("task_checklists").insert({ business_id: businessId, task_id: data.taskId, title: data.title, position: 999 })
      return fromDb(error, undefined, "We couldn't add the item.")
    },
  )
}

export async function removeChecklistItem(itemId: string): Promise<ActionResult> {
  return runAction({ permission: "tasks.manage", schema: z.uuid() }, itemId, async ({ data, supabase, businessId }) => {
    const { error } = await supabase.from("task_checklists").delete().eq("id", data).eq("business_id", businessId)
    return fromDb(error, undefined, "We couldn't remove the item.")
  })
}

export async function addComment(input: unknown): Promise<ActionResult> {
  return runAction({ schema: commentSchema }, input, async ({ data, supabase }) => {
    const { error } = await supabase.rpc("add_task_comment", { p_task_id: data.taskId, p_comment: data.comment })
    return fromDb(error, undefined, "We couldn't post the comment.")
  })
}

export async function registerTaskAttachment(input: unknown): Promise<ActionResult> {
  return runAction({ schema: attachmentSchema }, input, async ({ data, supabase, businessId }) => {
    if (!data.path.startsWith(`${businessId}/tasks/${data.taskId}/`)) return fail("Invalid file location.")
    const { error } = await supabase.from("task_attachments").insert({
      business_id: businessId,
      task_id: data.taskId,
      storage_path: data.path,
      file_name: data.fileName,
      size_bytes: data.size,
      content_type: data.contentType ?? null,
    })
    return fromDb(error, undefined, "We couldn't attach the file.", "File attached.")
  })
}

export async function deleteTaskAttachment(id: string): Promise<ActionResult> {
  return runAction({ schema: z.uuid() }, id, async ({ data, supabase, businessId }) => {
    const { data: row } = await supabase.from("task_attachments").select("storage_path").eq("id", data).eq("business_id", businessId).maybeSingle()
    if (!row) return fail("File not found.")
    const { error } = await supabase.from("task_attachments").delete().eq("id", data)
    if (error) return fromDb(error, undefined, "We couldn't remove the file.")
    await supabase.storage.from("attachments").remove([row.storage_path])
    return ok(undefined, "File removed.")
  })
}

/** Short-lived signed URL; storage policies re-check access. */
export async function attachmentUrl(path: string): Promise<ActionResult<{ url: string }>> {
  return runAction({ schema: z.string().max(500) }, path, async ({ data, supabase, businessId }) => {
    if (!data.startsWith(`${businessId}/`)) return fail("File not found.")
    const { data: signed, error } = await supabase.storage.from("attachments").createSignedUrl(data, 60)
    if (error || !signed) return fail("We couldn't open the file.")
    return ok({ url: signed.signedUrl })
  })
}

export async function saveProject(input: unknown): Promise<ActionResult> {
  return runAction({ permission: "tasks.manage", schema: projectSchema, revalidate: ["/tasks/projects"] }, input, async ({ data, supabase, businessId }) => {
    const row = { name: data.name, description: data.description, status: data.status, start_date: data.startDate, due_date: data.dueDate }
    const { error } = data.id
      ? await supabase.from("projects").update(row).eq("id", data.id).eq("business_id", businessId)
      : await supabase.from("projects").insert({ ...row, business_id: businessId })
    if (error?.code === "23505") return fail("A project with this name already exists.", { name: ["Name already in use"] })
    return fromDb(error, undefined, "We couldn't save the project.", data.id ? "Project saved." : "Project created.")
  })
}

export async function deleteProject(id: string): Promise<ActionResult> {
  return runAction({ permission: "tasks.manage", schema: z.uuid(), revalidate: ["/tasks/projects"] }, id, async ({ data, supabase, businessId }) => {
    const { error } = await supabase.from("projects").delete().eq("id", data).eq("business_id", businessId)
    return fromDb(error, undefined, "We couldn't delete the project.", "Project deleted. Its tasks were kept.")
  })
}

export async function refreshOverdue(): Promise<void> {
  await runAction({ schema: z.undefined() }, undefined, async ({ supabase, businessId }) => {
    await supabase.rpc("refresh_overdue_notifications", { p_business_id: businessId })
    return ok(undefined)
  })
}
