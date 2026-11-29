"use client"

import Link from "next/link"
import { useTransition } from "react"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { TextField, useZodForm } from "@/components/shared/form"
import { FieldGroup } from "@/components/ui/field"
import { signInSchema } from "../schemas"
import { signIn } from "../server/actions"

export function SignInForm({ next, defaultEmail }: { next?: string; defaultEmail?: string }) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(signInSchema, { defaultValues: { email: defaultEmail ?? "", password: "", next } })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await signIn(values)
      if (result) applyActionResult(form, result)
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <TextField control={form.control} name="email" label="Work email" type="email" autoComplete="email" />
        <TextField
          control={form.control}
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
        />
      </FieldGroup>
      <div className="-mt-2 text-right">
        <Link href="/forgot-password" className="text-sm text-primary underline-offset-4 hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton pending={pending} className="w-full">
        Sign in
      </SubmitButton>
    </form>
  )
}
