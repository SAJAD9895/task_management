import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { requireUser } from "@/lib/auth/dal"
import { NotificationPreferencesForm } from "@/modules/notifications/components/preferences-form"
import { getPreferences } from "@/modules/notifications/server/queries"

export const metadata: Metadata = { title: "Notification settings" }

export default async function NotificationSettingsPage() {
  await requireUser("/settings/notifications")
  const prefs = await getPreferences()
  return (
    <PageContainer>
      <PageHeader title="Notifications" description="Choose which in-app notifications you receive. These settings are personal." />
      <NotificationPreferencesForm initial={prefs} />
    </PageContainer>
  )
}
