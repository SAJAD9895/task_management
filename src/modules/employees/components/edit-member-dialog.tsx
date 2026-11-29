"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { SelectField, useZodForm } from "@/components/shared/form"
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
import { updateMemberSchema } from "../schemas"
import type { MemberRow } from "../server/queries"
import { updateMember } from "../server/actions"
import type { Option } from "./options"

type Props = {
  member: MemberRow
  roles: Option[]
  departments: Option[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EditMemberDialog({ member, roles, departments, open, onOpenChange }: Props) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(updateMemberSchema, {
    defaultValues: {
      membershipId: member.membershipId,
      roleId: member.role.id,
      departmentId: member.department?.id ?? "",
    },
  })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updateMember(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
      onOpenChange(false)
    }),
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {member.fullName}</DialogTitle>
          <DialogDescription>Role changes take effect on their next page load.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <FormMessage error={form.formState.errors.root?.server?.message} />
          <FieldGroup>
            <SelectField control={form.control} name="roleId" label="Role" options={roles} />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department"
              options={departments}
              emptyLabel="No department"
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <SubmitButton pending={pending}>Save changes</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
