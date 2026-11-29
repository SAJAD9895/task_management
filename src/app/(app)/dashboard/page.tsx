import type { Metadata } from "next"

import { ModulePlaceholder } from "@/components/shared/module-placeholder"
import { requireBusiness } from "@/lib/auth/dal"

export const metadata: Metadata = { title: "Dashboard" }

/** The dashboard's live data arrives in Phase 3. */
export default async function DashboardPage() {
  const ctx = await requireBusiness()
  const firstName = ctx.user.fullName.split(" ")[0]
  return (
    <ModulePlaceholder
      title={firstName ? `Welcome, ${firstName}` : "Dashboard"}
      phase={3}
      description={`${ctx.active.business.name} · ${ctx.active.role.name}. Today's tasks, income and expenses, balances, approvals and alerts will appear here.`}
    />
  )
}
