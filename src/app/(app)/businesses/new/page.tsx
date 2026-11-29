import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { Card, CardContent } from "@/components/ui/card"
import { requireUser } from "@/lib/auth/dal"
import { CreateBusinessForm } from "@/modules/businesses/components/create-business-form"

export const metadata: Metadata = { title: "Create business" }

export default async function NewBusinessPage() {
  await requireUser("/businesses/new")
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        title="Create a business"
        description="You'll be its owner. Each business has completely separate employees, records and settings."
      />
      <Card>
        <CardContent>
          <CreateBusinessForm />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
