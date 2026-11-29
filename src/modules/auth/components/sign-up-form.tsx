"use client"

import { MailCheck } from "lucide-react"
import { useState, useTransition } from "react"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { TextField, useZodForm } from "@/components/shared/form"
import { FieldGroup } from "@/components/ui/field"
import { signUpSchema } from "../schemas"
import { signUp } from "../server/actions"

export function SignUpForm({ next, defaultEmail }: { next?: string; defaultEmail?: string }) {
  const [pending, startTransition] = useTransition()
  const [sentTo, setSentTo] = useState<string | null>(null)
  const form = useZodForm(signUpSchema, {
    defaultValues: { fullName: "", email: defaultEmail ?? "", password: "", next },
  })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await signUp(values)
      if (!result) return
      if (result.ok) setSentTo(form.getValues("email"))
      else applyActionResult(form, result)
    }),
  )

  if (sentTo) {
    return (
      <div className="grid justify-items-center gap-3 py-4 text-center" role="status">
        <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <p className="font-medium">Check your email</p>
        <p className="text-sm text-muted-foreground">
          We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>. Open it to
          finish creating your account.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <TextField control={form.control} name="fullName" label="Full name" autoComplete="name" />
        <TextField control={form.control} name="email" label="Work email" type="email" autoComplete="email" />
        <TextField
          control={form.control}
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          description="At least 8 characters, with a letter and a number."
        />
      </FieldGroup>
      <SubmitButton pending={pending} className="w-full">
        Create account
      </SubmitButton>
    </form>
  )
}
