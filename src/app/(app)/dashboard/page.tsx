import type { Metadata } from "next"

import { ModulePlaceholder } from "@/components/shared/module-placeholder"

export const metadata: Metadata = { title: "Dashboard" }

/** Built in Phase 3 from live Supabase data. */
export default function DashboardPage() {
  return (
    <ModulePlaceholder
      title="Dashboard"
      phase={3}
      description="Today's tasks, income and expenses, balances, approvals and alerts for your business."
    />
  )
}
