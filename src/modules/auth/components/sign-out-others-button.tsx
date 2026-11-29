"use client"

import { ConfirmButton } from "@/components/shared/confirm-button"
import { Button } from "@/components/ui/button"
import { signOutOtherSessions } from "../server/actions"

export function SignOutOthersButton() {
  return (
    <ConfirmButton
      title="Sign out of all other sessions?"
      description="Every other browser and device signed in to your account will be signed out. This one stays signed in."
      confirmLabel="Sign out others"
      action={signOutOtherSessions}
    >
      <Button variant="outline">Sign out of other sessions</Button>
    </ConfirmButton>
  )
}
