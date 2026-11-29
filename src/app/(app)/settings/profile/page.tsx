import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { Card, CardContent } from "@/components/ui/card"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { BusinessProfileForm } from "@/modules/settings/components/settings-forms"

export const metadata: Metadata = { title: "Business profile" }

export default async function BusinessProfilePage() {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "business.manage")) {
    return (
      <PageContainer>
        <PageHeader title="Business profile" />
        <NoAccessState />
      </PageContainer>
    )
  }
  const b = ctx.active.business
  return (
    <PageContainer>
      <PageHeader title="Business profile" description={`Web address: ${b.slug}`} />
      <Card>
        <CardContent>
          <BusinessProfileForm
            readOnly={false}
            defaults={{ name: b.name, currency: b.currency, timezone: b.timezone, address: b.address }}
          />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
