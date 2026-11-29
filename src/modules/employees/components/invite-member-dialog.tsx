"use client"

import { Check, Copy, UserPlus } from "lucide-react"
import { useState, useTransition } from "react"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { SelectField, TextField, useZodForm } from "@/components/shared/form"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { inviteMemberSchema } from "../schemas"
import { inviteMember } from "../server/actions"
import type { Option } from "./options"

export function InviteMemberDialog({ roles, departments }: { roles: Option[]; departments: Option[] }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [created, setCreated] = useState<{ inviteUrl: string; email: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const defaultRole = roles.find((r) => r.label === "Employee")?.value ?? roles[0]?.value ?? ""
  const form = useZodForm(inviteMemberSchema, { defaultValues: { email: "", roleId: defaultRole, departmentId: "" } })

  const reset = () => {
    form.reset({ email: "", roleId: defaultRole, departmentId: "" })
    setCreated(null)
    setCopied(false)
  }

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await inviteMember(values)
      if (!result.ok) return applyActionResult(form, result)
      setCreated(result.data)
    }),
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden />
          Invite employee
        </Button>
      </DialogTrigger>
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Invitation created</DialogTitle>
              <DialogDescription>
                Send this link to <span className="font-medium text-foreground">{created.email}</span>. It works once,
                only for that email address, and expires in 7 days. For security it is shown only now.
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-2">
              <Input
                readOnly
                value={created.inviteUrl}
                aria-label="Invitation link"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(created.inviteUrl)
                  setCopied(true)
                }}
              >
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={reset}>
                Invite another
              </Button>
              <Button type="button" onClick={() => setOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Invite an employee</DialogTitle>
              <DialogDescription>They join this business with the role you choose once they accept.</DialogDescription>
            </DialogHeader>
            <form onSubmit={onSubmit} noValidate className="grid gap-5">
              <FormMessage error={form.formState.errors.root?.server?.message} />
              <FieldGroup>
                <TextField control={form.control} name="email" label="Email address" type="email" autoComplete="off" />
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
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <SubmitButton pending={pending}>Create invitation</SubmitButton>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
