"use client"

import { Building, Pencil, Plus, Trash2 } from "lucide-react"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { ConfirmButton } from "@/components/shared/confirm-button"
import { DataTable, dataTableColumnHelper } from "@/components/shared/data-table"
import { TextAreaField, TextField, useZodForm } from "@/components/shared/form"
import { EmptyState } from "@/components/shared/states"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { departmentSchema } from "../schemas"
import type { DepartmentRow } from "../server/queries"
import { deleteDepartment, saveDepartment } from "../server/actions"

const col = dataTableColumnHelper<DepartmentRow>()

export function DepartmentsManager({ departments, canManage }: { departments: DepartmentRow[]; canManage: boolean }) {
  const [editing, setEditing] = useState<DepartmentRow | "new" | null>(null)

  const columns = useMemo(
    () =>
      col.columns([
        col.accessor("name", {
          header: "Department",
          cell: (i) => <span className="font-medium">{i.getValue()}</span>,
        }),
        col.accessor("description", {
          header: "Description",
          enableSorting: false,
          cell: (i) => i.getValue() || <span className="text-muted-foreground">—</span>,
        }),
        col.accessor("memberCount", {
          header: "Employees",
          cell: (i) => <span className="numeric">{i.getValue()}</span>,
        }),
        col.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: (i) =>
            canManage ? (
              <div className="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edit ${i.row.original.name}`}
                  onClick={() => setEditing(i.row.original)}
                >
                  <Pencil aria-hidden />
                </Button>
                <ConfirmButton
                  title={`Delete ${i.row.original.name}?`}
                  description="Employees in this department stay in the business but become unassigned."
                  confirmLabel="Delete department"
                  destructive
                  action={() => deleteDepartment(i.row.original.id)}
                >
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${i.row.original.name}`}>
                    <Trash2 aria-hidden />
                  </Button>
                </ConfirmButton>
              </div>
            ) : null,
        }),
      ]),
    [canManage],
  )

  return (
    <div className="grid gap-4">
      {canManage ? (
        <div className="flex justify-end">
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            New department
          </Button>
        </div>
      ) : null}
      {departments.length === 0 ? (
        <EmptyState
          icon={Building}
          title="No departments yet"
          description="Group employees into departments such as Sales, Accounts or Warehouse. Managers can then run their own teams."
        />
      ) : (
        <DataTable caption="Departments" columns={columns} data={departments} getRowId={(d) => d.id} />
      )}
      {editing ? (
        <DepartmentDialog department={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  )
}

function DepartmentDialog({ department, onClose }: { department: DepartmentRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(departmentSchema, {
    defaultValues: { id: department?.id, name: department?.name ?? "", description: department?.description ?? "" },
  })
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await saveDepartment(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
      onClose()
    }),
  )
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{department ? "Edit department" : "New department"}</DialogTitle>
          <DialogDescription>Departments organise employees and, later, tasks and approvals.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <FormMessage error={form.formState.errors.root?.server?.message} />
          <FieldGroup>
            <TextField control={form.control} name="name" label="Name" />
            <TextAreaField control={form.control} name="description" label="Description" rows={3} />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton pending={pending}>{department ? "Save changes" : "Create department"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
