"use client"

import { useState, useTransition } from "react"

import { FormMessage, SubmitButton } from "@/components/shared/action-form"
import { acceptInvitation } from "../server/actions"

export function AcceptInvitationButton({ token, businessName }: { token: string; businessName: string }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string>()
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        startTransition(async () => {
          const result = await acceptInvitation(token)
          if (result && !result.ok) setError(result.error)
        })
      }}
    >
      <FormMessage error={error} />
      <SubmitButton pending={pending} className="w-full">
        Join {businessName}
      </SubmitButton>
    </form>
  )
}
