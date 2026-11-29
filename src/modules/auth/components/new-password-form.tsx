"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { TextField, useZodForm } from "@/components/shared/form"
import { FieldGroup } from "@/components/ui/field"
import { newPasswordSchema } from "../schemas"
import { updatePassword } from "../server/actions"

/** Used by the reset-password page and Settings → Security. */
export function NewPasswordForm({
  redirectTo,
  submitLabel = "Update password",
}: {
  redirectTo?: string
  submitLabel?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [done, setDone] = useState<string | null>(null)
  const form = useZodForm(newPasswordSchema, { defaultValues: { password: "", confirmPassword: "" } })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updatePassword(values)
      if (!result.ok) return applyActionResult(form, result)
      form.reset()
      setDone(result.message ?? "Password updated.")
      if (redirectTo) router.push(redirectTo)
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} success={done ?? undefined} />
      <FieldGroup>
        <TextField
          control={form.control}
          name="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          description="At least 8 characters, with a letter and a number."
        />
        <TextField
          control={form.control}
          name="confirmPassword"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
        />
      </FieldGroup>
      <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
    </form>
  )
}
