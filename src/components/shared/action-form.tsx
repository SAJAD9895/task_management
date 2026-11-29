"use client"

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { ActionResult } from "@/lib/actions"

/**
 * Push a failed ActionResult back into the form: field errors next to fields,
 * anything else into the root error shown by <FormMessage />.
 */
export function applyActionResult<TValues extends FieldValues, TOut extends FieldValues = TValues>(
  form: UseFormReturn<TValues, unknown, TOut>,
  result: ActionResult<unknown>,
) {
  if (result.ok) return
  const fields = Object.keys(form.getValues())
  let placed = false
  for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) {
    if (fields.includes(key) && messages[0]) {
      form.setError(key as Path<TValues>, { type: "server", message: messages[0] })
      placed = true
    }
  }
  if (!placed || !result.fieldErrors) form.setError("root.server", { type: "server", message: result.error })
}

export function FormMessage({ error, success }: { error?: string; success?: string }) {
  if (error) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertCircle aria-hidden />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )
  }
  if (success) {
    return (
      <Alert role="status" className="border-success/30 text-success">
        <CheckCircle2 aria-hidden />
        <AlertDescription className="text-foreground">{success}</AlertDescription>
      </Alert>
    )
  }
  return null
}

export function SubmitButton({
  pending,
  children,
  className,
  variant,
}: {
  pending: boolean
  children: React.ReactNode
  className?: string
  variant?: React.ComponentProps<typeof Button>["variant"]
}) {
  return (
    <Button type="submit" disabled={pending} aria-busy={pending || undefined} className={className} variant={variant}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </Button>
  )
}
