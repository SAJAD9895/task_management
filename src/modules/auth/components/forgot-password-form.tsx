"use client"

import { useState, useTransition } from "react"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { TextField, useZodForm } from "@/components/shared/form"
import { forgotPasswordSchema } from "../schemas"
import { requestPasswordReset } from "../server/actions"

export function ForgotPasswordForm() {
  const [pending, startTransition] = useTransition()
  const [sent, setSent] = useState<string | null>(null)
  const form = useZodForm(forgotPasswordSchema, { defaultValues: { email: "" } })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await requestPasswordReset(values)
      if (result.ok) setSent(result.message ?? "Check your email.")
      else applyActionResult(form, result)
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} success={sent ?? undefined} />
      <TextField control={form.control} name="email" label="Work email" type="email" autoComplete="email" />
      <SubmitButton pending={pending} className="w-full">
        Send reset link
      </SubmitButton>
    </form>
  )
}
