import type { Metadata } from "next"

import { requireUser } from "@/lib/auth/dal"
import { NewPasswordForm } from "@/modules/auth/components/new-password-form"
import { AuthCard } from "../auth-card"

export const metadata: Metadata = { title: "Set a new password" }

/** Reached from the emailed reset link, which signs the user in via /auth/callback. */
export default async function ResetPasswordPage() {
  const user = await requireUser("/reset-password")
  return (
    <AuthCard title="Set a new password" description={`For ${user.email}`}>
      <NewPasswordForm redirectTo="/dashboard" submitLabel="Save new password" />
    </AuthCard>
  )
}
