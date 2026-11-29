import { ModulePlaceholder } from "@/components/shared/module-placeholder"
import { requirePlatformAdmin } from "@/lib/auth/platform"

export default async function PlatformDashboardPage() {
  await requirePlatformAdmin()
  return (
    <ModulePlaceholder
      title="Platform Dashboard"
      phase={9}
      description="Businesses, subscriptions, revenue and system health across the platform."
    />
  )
}
