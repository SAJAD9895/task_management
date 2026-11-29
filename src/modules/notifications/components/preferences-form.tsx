"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { SubmitButton } from "@/components/shared/action-form"
import { Switch } from "@/components/ui/switch"
import { NOTIFICATION_TYPES } from "../types"
import { saveNotificationPreferences } from "../server/actions"

export function NotificationPreferencesForm({ initial }: { initial: Record<string, boolean> }) {
  const [prefs, setPrefs] = useState(() =>
    Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t.type, initial[t.type] ?? true])) as Record<string, boolean>,
  )
  const [pending, start] = useTransition()
  return (
    <form
      className="grid max-w-xl gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveNotificationPreferences(prefs)
          if (r.ok) toast.success(r.message ?? "Saved.")
          else toast.error(r.error)
        })
      }}
    >
      <ul className="divide-y rounded-lg border">
        {NOTIFICATION_TYPES.map((t) => (
          <li key={t.type} className="flex items-center justify-between gap-4 px-4 py-3">
            <label htmlFor={`pref-${t.type}`} className="text-sm">{t.label}</label>
            <Switch id={`pref-${t.type}`} checked={prefs[t.type]} onCheckedChange={(v) => setPrefs((p) => ({ ...p, [t.type]: v }))} />
          </li>
        ))}
      </ul>
      <SubmitButton pending={pending} className="justify-self-start">Save preferences</SubmitButton>
    </form>
  )
}
