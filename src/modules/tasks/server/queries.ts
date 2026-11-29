import "server-only"

import { createClient } from "@/lib/supabase/server"

export type TaskListRow = {
  id: string
  title: string
  status: string
  priority: string
  startDate: string | null
  dueDate: string | null
  projectName: string | null
  departmentName: string | null
  assignees: { id: string; name: string }[]
  checklistDone: number
  checklistTotal: number
  recurrence: string
}

export type TaskScope = "all" | "mine" | "team"

const LIST_SELECT = `id, title, status, priority, start_date, due_date, recurrence, department_id,
  project:projects!tasks_business_id_project_id_fkey (name),
  department:departments!tasks_business_id_department_id_fkey (name),
  assignments:task_assignments (user_id, profile:profiles!task_assignments_user_profile_fkey (full_name, email)),
  checklist:task_checklists (is_completed)`

export async function listTasks(
  businessId: string,
  opts: { scope: TaskScope; userId: string; departmentId?: string | null; status?: string; projectId?: string; from?: string; to?: string; limit?: number },
): Promise<TaskListRow[]> {
  const supabase = await createClient()
  let q = supabase.from("tasks").select(LIST_SELECT).eq("business_id", businessId)
  if (opts.status) q = q.eq("status", opts.status as never)
  if (opts.projectId) q = q.eq("project_id", opts.projectId)
  if (opts.scope === "team" && opts.departmentId) q = q.eq("department_id", opts.departmentId)
  if (opts.from) q = q.gte("due_date", opts.from)
  if (opts.to) q = q.lte("due_date", opts.to)
  const { data, error } = await q.order("due_date", { ascending: true, nullsFirst: false }).limit(opts.limit ?? 500)
  if (error) throw new Error(`Could not load tasks: ${error.message}`)
  let rows = (data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    startDate: t.start_date,
    dueDate: t.due_date,
    recurrence: t.recurrence,
    projectName: t.project?.name ?? null,
    departmentName: t.department?.name ?? null,
    assignees: (t.assignments ?? []).map((a) => ({ id: a.user_id, name: a.profile?.full_name || a.profile?.email || "Unknown" })),
    checklistDone: (t.checklist ?? []).filter((c) => c.is_completed).length,
    checklistTotal: (t.checklist ?? []).length,
  }))
  if (opts.scope === "mine") rows = rows.filter((t) => t.assignees.some((a) => a.id === opts.userId))
  return rows
}

export type TaskDetail = {
  id: string
  businessId: string
  title: string
  description: string | null
  status: string
  priority: string
  startDate: string | null
  dueDate: string | null
  recurrence: string
  requiresVerification: boolean
  projectId: string | null
  departmentId: string | null
  projectName: string | null
  departmentName: string | null
  createdBy: string | null
  createdByName: string | null
  completedAt: string | null
  assignees: { id: string; name: string }[]
  checklist: { id: string; title: string; isCompleted: boolean }[]
  comments: { id: string; userName: string; comment: string; createdAt: string }[]
  attachments: { id: string; fileName: string; size: number; path: string; createdAt: string }[]
  activity: { id: number; userName: string; action: string; details: Record<string, unknown>; createdAt: string }[]
  dependsOn: { id: string; title: string; status: string }[]
}

export async function getTask(id: string): Promise<TaskDetail | null> {
  const supabase = await createClient()
  const { data: t } = await supabase
    .from("tasks")
    .select(
      `id, business_id, title, description, status, priority, start_date, due_date, recurrence, requires_verification,
       project_id, department_id, created_by, completed_at,
       project:projects!tasks_business_id_project_id_fkey (name),
       department:departments!tasks_business_id_department_id_fkey (name),
       creator:profiles!tasks_created_by_profiles_fkey (full_name)`,
    )
    .eq("id", id)
    .maybeSingle()
  if (!t) return null
  const [assign, checklist, comments, attachments, activity, deps] = await Promise.all([
    supabase.from("task_assignments").select("user_id, profile:profiles!task_assignments_user_profile_fkey (full_name, email)").eq("task_id", id),
    supabase.from("task_checklists").select("id, title, is_completed").eq("task_id", id).order("position"),
    supabase.from("task_comments").select("id, comment, created_at, profile:profiles!task_comments_user_profile_fkey (full_name, email)").eq("task_id", id).order("created_at"),
    supabase.from("task_attachments").select("id, file_name, size_bytes, storage_path, created_at").eq("task_id", id).order("created_at"),
    supabase.from("task_activity").select("id, action, details, created_at, user_id").eq("task_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("task_dependencies").select("depends_on_task_id").eq("task_id", id),
  ])
  const depIds = (deps.data ?? []).map((d) => d.depends_on_task_id)
  const depTasks = depIds.length ? (await supabase.from("tasks").select("id, title, status").in("id", depIds)).data ?? [] : []
  const userIds = [...new Set((activity.data ?? []).map((a) => a.user_id).filter(Boolean))] as string[]
  const names = userIds.length ? (await supabase.from("profiles").select("id, full_name, email").in("id", userIds)).data ?? [] : []
  const nameOf = (uid: string | null) => names.find((n) => n.id === uid)?.full_name || names.find((n) => n.id === uid)?.email || "System"

  return {
    id: t.id,
    businessId: t.business_id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    startDate: t.start_date,
    dueDate: t.due_date,
    recurrence: t.recurrence,
    requiresVerification: t.requires_verification,
    projectId: t.project_id,
    departmentId: t.department_id,
    projectName: t.project?.name ?? null,
    departmentName: t.department?.name ?? null,
    createdBy: t.created_by,
    createdByName: t.creator?.full_name ?? null,
    completedAt: t.completed_at,
    assignees: (assign.data ?? []).map((a) => ({ id: a.user_id, name: a.profile?.full_name || a.profile?.email || "Unknown" })),
    checklist: (checklist.data ?? []).map((c) => ({ id: c.id, title: c.title, isCompleted: c.is_completed })),
    comments: (comments.data ?? []).map((c) => ({ id: c.id, comment: c.comment, createdAt: c.created_at, userName: c.profile?.full_name || c.profile?.email || "Unknown" })),
    attachments: (attachments.data ?? []).map((a) => ({ id: a.id, fileName: a.file_name, size: a.size_bytes, path: a.storage_path, createdAt: a.created_at })),
    activity: (activity.data ?? []).map((a) => ({ id: a.id, action: a.action, details: (a.details ?? {}) as Record<string, unknown>, createdAt: a.created_at, userName: nameOf(a.user_id) })),
    dependsOn: depTasks.map((d) => ({ id: d.id, title: d.title, status: d.status })),
  }
}

export type ProjectRow = { id: string; name: string; description: string | null; status: string; startDate: string | null; dueDate: string | null; open: number; done: number }

export async function listProjects(businessId: string): Promise<ProjectRow[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("projects")
    .select("id, name, description, status, start_date, due_date, tasks:tasks!tasks_business_id_project_id_fkey (status)")
    .eq("business_id", businessId)
    .order("status")
    .order("name")
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    status: p.status,
    startDate: p.start_date,
    dueDate: p.due_date,
    open: (p.tasks ?? []).filter((t) => !["completed", "cancelled"].includes(t.status)).length,
    done: (p.tasks ?? []).filter((t) => t.status === "completed").length,
  }))
}

export type Option = { value: string; label: string }

/** Options for task forms: active members, projects, departments. */
export async function taskFormOptions(businessId: string) {
  const supabase = await createClient()
  const [members, projects, departments] = await Promise.all([
    supabase.from("memberships").select("user_id, profile:profiles!memberships_user_id_profiles_fkey (full_name, email)").eq("business_id", businessId).eq("status", "active"),
    supabase.from("projects").select("id, name").eq("business_id", businessId).eq("status", "active").order("name"),
    supabase.from("departments").select("id, name").eq("business_id", businessId).order("name"),
  ])
  return {
    members: (members.data ?? []).map((m) => ({ value: m.user_id, label: m.profile?.full_name || m.profile?.email || "Unknown" })),
    projects: (projects.data ?? []).map((p) => ({ value: p.id, label: p.name })),
    departments: (departments.data ?? []).map((d) => ({ value: d.id, label: d.name })),
  }
}
