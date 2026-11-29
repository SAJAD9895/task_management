"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, type Control, type FieldPath, type FieldValues, type UseFormProps } from "react-hook-form"
import type { z } from "zod"

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

/**
 * React Hook Form bound to a Zod schema. The same schema is re-run on the server
 * inside the Server Action — client validation is for UX, never for security.
 */
export function useZodForm<TSchema extends z.ZodType<FieldValues, FieldValues>>(
  schema: TSchema,
  options?: Omit<UseFormProps<z.input<TSchema>, unknown, z.output<TSchema>>, "resolver">,
) {
  return useForm<z.input<TSchema>, unknown, z.output<TSchema>>({
    mode: "onTouched",
    ...options,
    resolver: zodResolver(schema),
  })
}

/** TOut is the schema's output type (it differs from TValues when the schema transforms). */
type BaseFieldProps<TValues extends FieldValues, TOut extends FieldValues = TValues> = {
  control: Control<TValues, unknown, TOut>
  name: FieldPath<TValues>
  label: string
  description?: string
  placeholder?: string
  disabled?: boolean
}

type TextFieldProps<TValues extends FieldValues, TOut extends FieldValues = TValues> = BaseFieldProps<TValues, TOut> & {
  type?: "text" | "email" | "password" | "tel" | "url" | "search"
  autoComplete?: string
  /** Use "decimal" for money inputs: they stay strings end to end. */
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]
}

export function TextField<TValues extends FieldValues, TOut extends FieldValues = TValues>({
  control,
  name,
  label,
  description,
  placeholder,
  disabled,
  type = "text",
  autoComplete,
  inputMode,
}: TextFieldProps<TValues, TOut>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const id = `field-${name}`
        const describedBy = [description ? `${id}-description` : null, fieldState.error ? `${id}-error` : null]
          .filter(Boolean)
          .join(" ")
        return (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <Input
              {...field}
              value={field.value ?? ""}
              id={id}
              type={type}
              placeholder={placeholder}
              disabled={disabled}
              autoComplete={autoComplete}
              inputMode={inputMode}
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={describedBy || undefined}
            />
            {description ? <FieldDescription id={`${id}-description`}>{description}</FieldDescription> : null}
            {fieldState.error ? <FieldError id={`${id}-error`}>{fieldState.error.message}</FieldError> : null}
          </Field>
        )
      }}
    />
  )
}

export function TextAreaField<TValues extends FieldValues, TOut extends FieldValues = TValues>({
  control,
  name,
  label,
  description,
  placeholder,
  disabled,
  rows = 4,
}: BaseFieldProps<TValues, TOut> & { rows?: number }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const id = `field-${name}`
        return (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <Textarea
              {...field}
              value={field.value ?? ""}
              id={id}
              rows={rows}
              placeholder={placeholder}
              disabled={disabled}
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={fieldState.error ? `${id}-error` : undefined}
            />
            {description ? <FieldDescription>{description}</FieldDescription> : null}
            {fieldState.error ? <FieldError id={`${id}-error`}>{fieldState.error.message}</FieldError> : null}
          </Field>
        )
      }}
    />
  )
}

type SelectOption = { value: string; label: string }

/** Select bound to a form field. `emptyLabel` adds a "none" option that maps to "". */
export function SelectField<TValues extends FieldValues, TOut extends FieldValues = TValues>({
  control,
  name,
  label,
  description,
  disabled,
  options,
  placeholder = "Select…",
  emptyLabel,
}: BaseFieldProps<TValues, TOut> & { options: SelectOption[]; emptyLabel?: string }) {
  const NONE = "__none__"
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const id = `field-${name}`
        const value = field.value ? String(field.value) : emptyLabel ? NONE : ""
        return (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <Select value={value} onValueChange={(v) => field.onChange(v === NONE ? "" : v)} disabled={disabled}>
              <SelectTrigger
                id={id}
                className="w-full"
                aria-invalid={fieldState.invalid || undefined}
                onBlur={field.onBlur}
              >
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                {emptyLabel ? <SelectItem value={NONE}>{emptyLabel}</SelectItem> : null}
                {options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {description ? <FieldDescription>{description}</FieldDescription> : null}
            {fieldState.error ? <FieldError>{fieldState.error.message}</FieldError> : null}
          </Field>
        )
      }}
    />
  )
}
