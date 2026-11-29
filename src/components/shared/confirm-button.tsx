"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import type { ActionResult } from "@/lib/actions"

type ConfirmProps = {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  action: () => Promise<ActionResult<unknown>>
}

/**
 * Controlled confirmation dialog that runs a Server Action and reports the result
 * as a toast. Render it outside menus (menus unmount their content on close).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  confirmLabel,
  destructive,
  action,
}: ConfirmProps & { open: boolean; onOpenChange: (open: boolean) => void; trigger?: React.ReactElement }) {
  const [pending, startTransition] = useTransition()

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {trigger ? <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger> : null}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={(event) => {
              event.preventDefault()
              startTransition(async () => {
                const result = await action()
                if (result.ok) {
                  toast.success(result.message ?? "Done.")
                  onOpenChange(false)
                } else {
                  toast.error(result.error)
                }
              })
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Button-triggered confirmation (for triggers that are not inside a menu). */
export function ConfirmButton({ children, ...props }: ConfirmProps & { children: React.ReactElement }) {
  const [open, setOpen] = useState(false)
  return <ConfirmDialog {...props} open={open} onOpenChange={setOpen} trigger={children} />
}
