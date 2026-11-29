"use client"

import { Pencil, Plus, Trash2, X } from "lucide-react"
import { useState, useTransition } from "react"
import { Controller } from "react-hook-form"
import { toast } from "sonner"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { ConfirmButton } from "@/components/shared/confirm-button"
import { SelectField, TextField, useZodForm } from "@/components/shared/form"
import { StatusBadge } from "@/components/shared/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { formatMoney } from "@/lib/format"
import { approvalRuleSchema } from "../schemas"
import type { RuleRow } from "../server/queries"
import { deleteApprovalRule, saveApprovalRule } from "../server/actions"
import { ENTITY_LABELS } from "../types"

type RoleOption = { key: string; name: string }

export function RulesManager({ rules, roles, currency, canManage }: { rules: RuleRow[]; roles: RoleOption[]; currency: string; canManage: boolean }) {
  const [editing, setEditing] = useState<RuleRow | "new" | null>(null)
  const roleName = (key: string) => roles.find((r) => r.key === key)?.name ?? key
  const groups = Object.keys(ENTITY_LABELS).map((type) => ({ type, rules: rules.filter((r) => r.entityType === type) }))

  return (
    <div className="grid gap-4">
      {canManage ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New rule
          </Button>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <Card key={g.type}>
            <CardHeader>
              <CardTitle>{ENTITY_LABELS[g.type]}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {g.rules.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rule — these post without approval.</p>
              ) : (
                g.rules.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
                    <div className="grid min-w-48 flex-1 gap-1">
                      <span className="font-medium">{r.name}</span>
                      <span className="numeric text-xs text-muted-foreground">
                        {formatMoney(r.minAmount, currency)} {r.maxAmount ? `to under ${formatMoney(r.maxAmount, currency)}` : "and above"}
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        {r.steps.map((s, i) => (
                          <Badge key={i} variant="secondary">{i + 1}. {roleName(s)}</Badge>
                        ))}
                      </span>
                    </div>
                    {!r.isActive ? <StatusBadge status="archived" label="Off" /> : null}
                    {canManage ? (
                      <span className="flex gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil aria-hidden /></Button>
                        <ConfirmButton title={`Delete "${r.name}"?`} description="Matching requests will no longer need this approval." confirmLabel="Delete rule" destructive action={() => deleteApprovalRule(r.id)}>
                          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`}><Trash2 aria-hidden /></Button>
                        </ConfirmButton>
                      </span>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      {editing ? <RuleDialog rule={editing === "new" ? null : editing} roles={roles} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

function RuleDialog({ rule, roles, onClose }: { rule: RuleRow | null; roles: RoleOption[]; onClose: () => void }) {
  const [pending, start] = useTransition()
  const form = useZodForm(approvalRuleSchema, {
    defaultValues: {
      id: rule?.id,
      name: rule?.name ?? "",
      entityType: (rule?.entityType as "expense") ?? "expense",
      minAmount: rule?.minAmount ?? "0",
      maxAmount: rule?.maxAmount ?? "",
      steps: rule?.steps ?? ["manager"],
      separationOfDuties: rule?.separationOfDuties ?? true,
      isActive: rule?.isActive ?? true,
    },
  })
  const onSubmit = form.handleSubmit((values) =>
    start(async () => {
      const r = await saveApprovalRule(values)
      if (!r.ok) return applyActionResult(form, r)
      toast.success(r.message ?? "Saved.")
      onClose()
    }),
  )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{rule ? "Edit approval rule" : "New approval rule"}</DialogTitle>
          <DialogDescription>Requests in the amount range go through these steps in order.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <FormMessage error={form.formState.errors.root?.server?.message} />
          <FieldGroup>
            <TextField control={form.control} name="name" label="Name" />
            <SelectField
              control={form.control}
              name="entityType"
              label="Applies to"
              disabled={Boolean(rule)}
              options={Object.entries(ENTITY_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="minAmount" label="From amount" inputMode="decimal" />
              <TextField control={form.control} name="maxAmount" label="Up to (not including)" inputMode="decimal" description="Blank = no upper limit" />
            </div>
            <Controller
              control={form.control}
              name="steps"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel>Approval steps (in order)</FieldLabel>
                  <div className="grid gap-2">
                    {field.value.map((step, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="numeric w-5 text-sm text-muted-foreground">{i + 1}.</span>
                        <Select value={step} onValueChange={(v) => field.onChange(field.value.map((s, j) => (j === i ? v : s)))}>
                          <SelectTrigger className="flex-1" aria-label={`Step ${i + 1} role`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {roles.map((r) => <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove step ${i + 1}`} disabled={field.value.length === 1}
                          onClick={() => field.onChange(field.value.filter((_, j) => j !== i))}>
                          <X aria-hidden />
                        </Button>
                      </div>
                    ))}
                    {field.value.length < 5 ? (
                      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => field.onChange([...field.value, "owner"])}>
                        <Plus aria-hidden /> Add step
                      </Button>
                    ) : null}
                  </div>
                  {fieldState.error ? <FieldError>{fieldState.error.message}</FieldError> : null}
                </Field>
              )}
            />
            <Controller control={form.control} name="separationOfDuties" render={({ field }) => (
              <label className="flex items-center justify-between gap-4 text-sm">
                Requester can never approve their own request; one person approves one step
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )} />
            <Controller control={form.control} name="isActive" render={({ field }) => (
              <label className="flex items-center justify-between gap-4 text-sm">
                Rule is active
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )} />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <SubmitButton pending={pending}>{rule ? "Save rule" : "Create rule"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
