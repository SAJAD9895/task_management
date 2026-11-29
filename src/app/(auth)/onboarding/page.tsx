import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { getActiveContext, requireUser } from "@/lib/auth/dal"
import { CreateBusinessForm } from "@/modules/businesses/components/create-business-form"
import { AuthCard } from "../auth-card"

export const metadata: Metadata = { title: "Set up your business" }

/** First-run: a signed-in user with no business creates one (or waits for an invitation). */
export default async function OnboardingPage() {
  const user = await requireUser("/onboarding")
  const ctx = await getActiveContext()
  if (ctx?.active) redirect("/dashboard")

  return (
    <AuthCard
      className="max-w-lg"
      title={`Welcome${user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
      description="Create your business to get started. If a colleague invited you, open the link from their invitation instead."
    >
      <CreateBusinessForm />
    </AuthCard>
  )
}
