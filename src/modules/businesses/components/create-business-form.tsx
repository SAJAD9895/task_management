"use client"

import { useEffect, useMemo, useRef, useTransition } from "react"
import { Controller } from "react-hook-form"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { TextField, useZodForm } from "@/components/shared/form"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CURRENCIES, createBusinessSchema, DEFAULT_TIMEZONE, slugify } from "../schemas"
import { createBusiness } from "../server/actions"

function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone")
  } catch {
    return [DEFAULT_TIMEZONE]
  }
}

export function CreateBusinessForm({ submitLabel = "Create business" }: { submitLabel?: string }) {
  const [pending, startTransition] = useTransition()
  const slugEdited = useRef(false)
  const zones = useMemo(() => timeZones(), [])
  const form = useZodForm(createBusinessSchema, {
    defaultValues: { name: "", slug: "", currency: "INR", timezone: DEFAULT_TIMEZONE },
  })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await createBusiness(values)
      if (result) applyActionResult(form, result)
    }),
  )

  // Suggest a web address from the name until the user edits the address themselves.
  useEffect(() => {
    const subscription = form.watch((values, { name, type }) => {
      if (name === "slug" && type === "change") slugEdited.current = true
      if (name === "name" && !slugEdited.current) {
        form.setValue("slug", slugify(values.name ?? ""), { shouldValidate: form.formState.isSubmitted })
      }
    })
    return () => subscription.unsubscribe()
  }, [form])

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <TextField control={form.control} name="name" label="Business name" autoComplete="organization" />
        <TextField
          control={form.control}
          name="slug"
          label="Web address"
          description="Lowercase letters, numbers and hyphens. Used in links; it can't be changed later."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller
            control={form.control}
            name="currency"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor="field-currency">Currency</FieldLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="field-currency" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldState.error ? <FieldError>{fieldState.error.message}</FieldError> : null}
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="timezone"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor="field-timezone">Time zone</FieldLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="field-timezone" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {zones.map((z) => (
                      <SelectItem key={z} value={z}>
                        {z.replaceAll("_", " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldState.error ? <FieldError>{fieldState.error.message}</FieldError> : null}
              </Field>
            )}
          />
        </div>
      </FieldGroup>
      <SubmitButton pending={pending} className="w-full sm:w-auto">
        {submitLabel}
      </SubmitButton>
    </form>
  )
}
