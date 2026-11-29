import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { Card, CardContent } from "@/components/ui/card"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { BusinessPreferencesForm } from "@/modules/settings/components/settings-forms"
import { getBusinessPreferences } from "@/modules/settings/server/queries"

export const metadata: Metadata = { title: "Business settings" }

export default async function BusinessSettingsPage() {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "business.manage")) {
    return (
      <PageContainer>
        <PageHeader title="Business settings" />
        <NoAccessState />
      </PageContainer>
    )
  }
  const preferences = await getBusinessPreferences(ctx.active.business.id)
  return (
    <PageContainer>
      <PageHeader title="Business settings" description="Calendar and formatting preferences used across reports." />
      <Card>
        <CardContent>
          <BusinessPreferencesForm defaults={preferences} readOnly={false} />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
