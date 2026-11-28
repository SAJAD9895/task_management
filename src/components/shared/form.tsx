"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, type Control, type FieldPath, type FieldValues, type UseFormProps } from "react-hook-form"
import type { z } from "zod"

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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

type BaseFieldProps<TValues extends FieldValues> = {
  control: Control<TValues>
  name: FieldPath<TValues>
  label: string
  description?: string
  placeholder?: string
  disabled?: boolean
}

type TextFieldProps<TValues extends FieldValues> = BaseFieldProps<TValues> & {
  type?: "text" | "email" | "password" | "tel" | "url" | "search"
  autoComplete?: string
  /** Use "decimal" for money inputs: they stay strings end to end. */
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]
}

export function TextField<TValues extends FieldValues>({
  control,
  name,
  label,
  description,
  placeholder,
  disabled,
  type = "text",
  autoComplete,
  inputMode,
}: TextFieldProps<TValues>) {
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

export function TextAreaField<TValues extends FieldValues>({
  control,
  name,
  label,
  description,
  placeholder,
  disabled,
  rows = 4,
}: BaseFieldProps<TValues> & { rows?: number }) {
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
