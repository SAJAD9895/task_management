"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { applyActionResult, FormMessage, SubmitButton } from "@/components/shared/action-form"
import { SelectField, TextAreaField, TextField, useZodForm } from "@/components/shared/form"
import { FieldGroup } from "@/components/ui/field"
import { CURRENCIES } from "@/modules/businesses/schemas"
import {
  businessPreferencesSchema,
  businessProfileSchema,
  userProfileSchema,
  type BusinessPreferences,
} from "../schemas"
import { updateBusinessPreferences, updateBusinessProfile, updateMyProfile } from "../server/actions"

function timeZoneOptions(current: string) {
  let zones: string[] = []
  try {
    zones = Intl.supportedValuesOf("timeZone")
  } catch {
    zones = []
  }
  if (!zones.includes(current)) zones = [current, ...zones]
  return zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))
}

export function BusinessProfileForm({
  defaults,
  readOnly,
}: {
  defaults: { name: string; currency: string; timezone: string; address: string | null }
  readOnly: boolean
}) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(businessProfileSchema, { defaultValues: { ...defaults, address: defaults.address ?? "" } })
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updateBusinessProfile(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
    }),
  )
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <TextField control={form.control} name="name" label="Business name" disabled={readOnly} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            control={form.control}
            name="currency"
            label="Currency"
            disabled={readOnly}
            options={CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
            description="Changing currency will be locked once financial records exist (Phase 5)."
          />
          <SelectField
            control={form.control}
            name="timezone"
            label="Time zone"
            disabled={readOnly}
            options={timeZoneOptions(defaults.timezone)}
          />
        </div>
        <TextAreaField control={form.control} name="address" label="Address" rows={3} disabled={readOnly} />
      </FieldGroup>
      {readOnly ? null : (
        <SubmitButton pending={pending} className="justify-self-start">
          Save profile
        </SubmitButton>
      )}
    </form>
  )
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

export function BusinessPreferencesForm({ defaults, readOnly }: { defaults: BusinessPreferences; readOnly: boolean }) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(businessPreferencesSchema, { defaultValues: defaults })
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updateBusinessPreferences(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
    }),
  )
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <SelectField
          control={form.control}
          name="week_start"
          label="Week starts on"
          disabled={readOnly}
          options={[
            { value: "monday", label: "Monday" },
            { value: "sunday", label: "Sunday" },
            { value: "saturday", label: "Saturday" },
          ]}
        />
        <SelectField
          control={form.control}
          name="fiscal_year_start_month"
          label="Financial year starts in"
          disabled={readOnly}
          options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
        />
        <SelectField
          control={form.control}
          name="date_format"
          label="Date format"
          disabled={readOnly}
          options={[
            { value: "d MMM yyyy", label: "28 Nov 2026" },
            { value: "dd/MM/yyyy", label: "28/11/2026" },
            { value: "MM/dd/yyyy", label: "11/28/2026" },
            { value: "yyyy-MM-dd", label: "2026-11-28" },
          ]}
        />
      </FieldGroup>
      {readOnly ? null : (
        <SubmitButton pending={pending} className="justify-self-start">
          Save settings
        </SubmitButton>
      )}
    </form>
  )
}

export function UserProfileForm({ fullName, email }: { fullName: string; email: string }) {
  const [pending, startTransition] = useTransition()
  const form = useZodForm(userProfileSchema, { defaultValues: { fullName } })
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updateMyProfile(values)
      if (!result.ok) return applyActionResult(form, result)
      toast.success(result.message ?? "Saved.")
    }),
  )
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-5">
      <FormMessage error={form.formState.errors.root?.server?.message} />
      <FieldGroup>
        <TextField control={form.control} name="fullName" label="Full name" autoComplete="name" />
        <div className="grid gap-1 text-sm">
          <span className="font-medium">Email</span>
          <span className="text-muted-foreground">{email}</span>
        </div>
      </FieldGroup>
      <SubmitButton pending={pending} className="justify-self-start">
        Save profile
      </SubmitButton>
    </form>
  )
}
