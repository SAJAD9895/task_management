import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { requireBusiness } from "@/lib/auth/dal"
import { ApprovalsTable } from "@/modules/approvals/components/approvals-table"
import { listApprovals } from "@/modules/approvals/server/queries"

export const metadata: Metadata = { title: "Approved requests" }

export default async function Page() {
  const ctx = await requireBusiness()
  const rows = await listApprovals(ctx.active.business.id, ["approved"])
  return (
    <PageContainer>
      <PageHeader title="Approved requests" description="Requests that completed every approval step." />
      <ApprovalsTable rows={rows} currency={ctx.active.business.currency} caption="Approved requests" empty="Nothing here yet." />
    </PageContainer>
  )
}
