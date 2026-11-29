"use server"

import { z } from "zod"

import { fail, ok, type ActionResult } from "@/lib/actions"
import { fromDb, runAction } from "@/lib/server-action"
import { actOnApprovalSchema, approvalRuleSchema } from "../schemas"

const APPROVAL_PATHS = ["/approvals", "/approvals/approved", "/approvals/rejected", "/dashboard"]

export async function actOnApproval(input: unknown): Promise<ActionResult> {
  return runAction({ schema: actOnApprovalSchema, revalidate: APPROVAL_PATHS, area: "approvals.act" }, input, async ({ data, supabase }) => {
    const { data: result, error } = await supabase.rpc("act_on_approval", {
      p_request_id: data.requestId,
      p_action: data.action,
      p_comment: data.comment ?? undefined,
    })
    if (error) return fromDb(error, undefined, "We couldn't record your decision.")
    const r = result as { ok: boolean; error?: string; status?: string }
    if (!r.ok) return fail(r.error ?? "You can't act on this request.")
    const message =
      r.status === "approved" ? "Approved." : r.status === "pending" ? "Approved — sent to the next approver." : r.status === "rejected" ? "Rejected." : "Changes requested."
    return ok(undefined, message)
  })
}

export async function withdrawApproval(requestId: string): Promise<ActionResult> {
  return runAction({ schema: z.uuid(), revalidate: APPROVAL_PATHS }, requestId, async ({ data, supabase }) => {
    const { error } = await supabase.rpc("cancel_approval", { p_request_id: data })
    return fromDb(error, undefined, "We couldn't withdraw this request.", "Request withdrawn.")
  })
}

export async function saveApprovalRule(input: unknown): Promise<ActionResult> {
  return runAction(
    { permission: "approvals.configure", schema: approvalRuleSchema, revalidate: ["/approvals/rules"], area: "approvals.rules" },
    input,
    async ({ data, supabase, businessId }) => {
      const row = {
        name: data.name,
        min_amount: data.minAmount,
        max_amount: data.maxAmount,
        steps: data.steps,
        separation_of_duties: data.separationOfDuties,
        is_active: data.isActive,
      }
      const { error } = data.id
        ? await supabase.from("approval_rules").update(row).eq("id", data.id).eq("business_id", businessId)
        : await supabase.from("approval_rules").insert({ ...row, business_id: businessId, entity_type: data.entityType })
      return fromDb(error, undefined, "We couldn't save the rule.", data.id ? "Rule updated." : "Rule created.")
    },
  )
}

export async function deleteApprovalRule(id: string): Promise<ActionResult> {
  return runAction({ permission: "approvals.configure", schema: z.uuid(), revalidate: ["/approvals/rules"] }, id, async ({ data, supabase, businessId }) => {
    const { error } = await supabase.from("approval_rules").delete().eq("id", data).eq("business_id", businessId)
    return fromDb(error, undefined, "We couldn't delete the rule.", "Rule deleted.")
  })
}
