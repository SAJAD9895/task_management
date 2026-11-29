"use client"

import { Lock, Plus, Trash2 } from "lucide-react"
import { useState, useTransition } from "react"
import { Controller } from "react-hook-form"
import { toast } from "sonner"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { ConfirmButton } from "@/components/shared/confirm-button"
import { TextAreaField, TextField, useZodForm } from "@/components/shared/form"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { PERMISSION_MODULES, PERMISSIONS, type Permission } from "@/config/permissions"
import { roleSchema } from "../schemas"
import type { RoleRow } from "../server/queries"
import { deleteRole, saveRole } from "../server/actions"

const MODULES = Object.entries(PERMISSION_MODULES).map(([key, label]) => ({
  key,
  label,
  permissions: PERMISSIONS.filter((p) => p.module === key),
}))

export function RolesManager({ roles, canManage }: { roles: RoleRow[]; canManage: boolean }) {
  const [editing, setEditing] = useState<RoleRow | "new" | null>(null)

  return (
    <div className="grid gap-4">
      {canManage ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            New role
          </Button>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {roles.map((role) => (
          <Card key={role.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {role.name}
                {role.isSystem ? <Badge variant="secondary">Default</Badge> : null}
              </CardTitle>
              {role.description ? <CardDescription>{role.description}</CardDescription> : null}
              <CardAction className="flex gap-1">
                {role.key === "owner" ? (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="size-3.5" aria-hidden /> Full access
                  </span>
                ) : canManage ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => setEditing(role)}>
                      Edit
                    </Button>
                    {!role.isSystem ? (
                      <ConfirmButton
                        title={`Delete the ${role.name} role?`}
                        description="Only roles that no employee currently has can be deleted. Pending invitations with this role are cancelled."
                        confirmLabel="Delete role"
                        destructive
                        action={() => deleteRole(role.id)}
                      >
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${role.name}`}>
                          <Trash2 aria-hidden />
                        </Button>
                      </ConfirmButton>
                    ) : null}
                  </>
                ) : null}
              </CardAction>
            </CardHeader>
            <CardContent>
              <PermissionSummary permissions={role.permissions} />
            </CardContent>
          </Card>
        ))}
      </div>
      {editing ? <RoleDialog role={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

function PermissionSummary({ permissions }: { permissions: Permission[] }) {
  const granted = MODULES.map((m) => ({
    ...m,
    count: m.permissions.filter((p) => permissions.includes(p.key)).length,
  })).filter((m) => m.count > 0)
  if (granted.length === 0)
    return <p className="text-sm text-muted-foreground">No permissions — can only see their own work.</p>
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Permissions">
      {granted.map((m) => (
        <li key={m.key}>
          <Badge variant="outline" className="font-normal">
            {m.label}
            <span className="numeric text-muted-foreground">
              {m.count}/{m.permissions.length}
            </span>
          </Badge>
        </li>
      ))}
    </ul>
  )
}

function RoleDialog({ role, onClose }: { role: RoleRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(roleSchema, {
    defaultValues: {
      id: role?.id,
      name: role?.name ?? "",
      description: role?.description ?? "",
      permissions: role?.permissions ?? [],
    },
  })
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await saveRole(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
      onClose()
    }),
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{role ? `Edit ${role.name}` : "New role"}</DialogTitle>
          <DialogDescription>
            Permissions are enforced by the server and the database, not just hidden in the menu.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <FormMessage error={form.formState.errors.root?.server?.message} />
          <FieldGroup>
            {role?.isSystem ? null : <TextField control={form.control} name="name" label="Role name" />}
            <TextAreaField control={form.control} name="description" label="Description" rows={2} />
          </FieldGroup>
          <Controller
            control={form.control}
            name="permissions"
            render={({ field }) => {
              const selected = new Set(field.value)
              const toggle = (key: Permission, on: boolean) => {
                const next = new Set(selected)
                if (on) next.add(key)
                else next.delete(key)
                field.onChange([...next])
              }
              return (
                <ScrollArea className="max-h-80 rounded-lg border">
                  <div className="grid gap-5 p-4 sm:grid-cols-2">
                    {MODULES.map((module) => (
                      <FieldSet key={module.key} className="gap-2">
                        <FieldLegend variant="label">{module.label}</FieldLegend>
                        {module.permissions.map((p) => (
                          <label key={p.key} className="flex items-start gap-2 text-sm">
                            <Checkbox
                              checked={selected.has(p.key)}
                              onCheckedChange={(v) => toggle(p.key, v === true)}
                              className="mt-0.5"
                            />
                            {p.label}
                          </label>
                        ))}
                      </FieldSet>
                    ))}
                  </div>
                </ScrollArea>
              )
            }}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton pending={pending}>{role ? "Save role" : "Create role"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
