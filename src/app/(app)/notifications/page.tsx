import type { Metadata } from "next"
import { BellOff } from "lucide-react"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { EmptyState } from "@/components/shared/states"
import { requireBusiness } from "@/lib/auth/dal"
import { NotificationsList } from "@/modules/notifications/components/notifications-list"
import { listNotifications } from "@/modules/notifications/server/queries"

export const metadata: Metadata = { title: "Notifications" }

export default async function NotificationsPage() {
  const ctx = await requireBusiness()
  const notifications = await listNotifications(ctx.active.business.id, 100)
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Notifications" description={`Updates for you in ${ctx.active.business.name}.`} />
      {notifications.length === 0 ? (
        <EmptyState icon={BellOff} title="No notifications yet" description="Approvals, task updates and alerts will appear here." />
      ) : (
        <NotificationsList notifications={notifications} />
      )}
    </PageContainer>
  )
}
