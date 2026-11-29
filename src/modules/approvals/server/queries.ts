import "server-only"

import type { BusinessContext } from "@/lib/auth/dal"
import { createClient } from "@/lib/supabase/server"

export type ApprovalRow = {
  id: string
  entityType: string
  entityId: string
  title: string
  amount: string | null
  status: string
  currentStep: number
  totalSteps: number
  currentRole: string | null
  requestedBy: string
  requesterName: string
  createdAt: string
  decidedAt: string | null
  separationOfDuties: boolean
}

const SELECT = `id, entity_type, entity_id, title, amount::text, status, current_step, requested_by, created_at, decided_at, separation_of_duties,
  requester:profiles!approval_requests_requested_by_profiles_fkey (full_name, email),
  steps:approval_steps (step_number, approver_role, status)`

type Raw = {
  id: string; entity_type: string; entity_id: string; title: string; amount: string | null; status: string; current_step: number
  requested_by: string; created_at: string; decided_at: string | null; separation_of_duties: boolean
  requester: { full_name: string; email: string } | null
  steps: { step_number: number; approver_role: string; status: string }[]
}

function map(r: Raw): ApprovalRow {
  const steps = [...(r.steps ?? [])].sort((a, b) => a.step_number - b.step_number)
  return {
    id: r.id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    title: r.title,
    amount: r.amount,
    status: r.status,
    currentStep: r.current_step,
    totalSteps: steps.length,
    currentRole: steps.find((s) => s.step_number === r.current_step)?.approver_role ?? null,
    requestedBy: r.requested_by,
    requesterName: r.requester?.full_name || r.requester?.email || "Unknown",
    createdAt: r.created_at,
    decidedAt: r.decided_at,
    separationOfDuties: r.separation_of_duties,
  }
}

export async function listApprovals(businessId: string, statuses: string[], limit = 200): Promise<ApprovalRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("approval_requests")
    .select(SELECT)
    .eq("business_id", businessId)
    .in("status", statuses as never[])
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw new Error(`Could not load approvals: ${error.message}`)
  return ((data ?? []) as unknown as Raw[]).map(map)
}

/** Mirrors act_on_approval's routing (the database re-checks on every action). */
export function canActOn(row: ApprovalRow, ctx: BusinessContext): boolean {
  if (row.status !== "pending") return false
  const isOwner = ctx.active.role.key === "owner"
  if (!isOwner && !ctx.active.permissions.includes("approvals.act")) return false
  if (row.separationOfDuties && row.requestedBy === ctx.user.id) return false
  return isOwner || row.currentRole === ctx.active.role.key
}

export type ApprovalDetail = ApprovalRow & {
  steps: { stepNumber: number; role: string; status: string; approverName: string | null; actedAt: string | null }[]
  actions: { id: number; action: string; stepNumber: number | null; comments: string | null; byName: string; createdAt: string }[]
}

export async function getApproval(id: string): Promise<ApprovalDetail | null> {
  const supabase = await createClient()
  const { data } = await supabase.from("approval_requests").select(SELECT).eq("id", id).maybeSingle()
  if (!data) return null
  const base = map(data as unknown as Raw)
  const [{ data: steps }, { data: actions }] = await Promise.all([
    supabase
      .from("approval_steps")
      .select("step_number, approver_role, status, acted_at, approver:profiles!approval_steps_approver_user_id_profiles_fkey (full_name)")
      .eq("approval_id", id)
      .order("step_number"),
    supabase
      .from("approval_actions")
      .select("id, action, step_number, comments, created_at, actor:profiles!approval_actions_action_by_profiles_fkey (full_name, email)")
      .eq("approval_id", id)
      .order("created_at"),
  ])
  return {
    ...base,
    steps: (steps ?? []).map((s) => ({
      stepNumber: s.step_number,
      role: s.approver_role,
      status: s.status,
      approverName: s.approver?.full_name ?? null,
      actedAt: s.acted_at,
    })),
    actions: (actions ?? []).map((a) => ({
      id: a.id,
      action: a.action,
      stepNumber: a.step_number,
      comments: a.comments,
      byName: a.actor?.full_name || a.actor?.email || "System",
      createdAt: a.created_at,
    })),
  }
}

export type RuleRow = {
  id: string
  name: string
  entityType: string
  minAmount: string
  maxAmount: string | null
  steps: string[]
  separationOfDuties: boolean
  isActive: boolean
}

export async function listRules(businessId: string): Promise<RuleRow[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("approval_rules")
    .select("id, name, entity_type, min_amount::text, max_amount::text, steps, separation_of_duties, is_active")
    .eq("business_id", businessId)
    .order("entity_type")
    .order("min_amount")
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    entityType: r.entity_type,
    minAmount: r.min_amount,
    maxAmount: r.max_amount,
    steps: r.steps,
    separationOfDuties: r.separation_of_duties,
    isActive: r.is_active,
  }))
}
