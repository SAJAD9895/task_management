import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { requireBusiness } from "@/lib/auth/dal"
import { ApprovalsTable } from "@/modules/approvals/components/approvals-table"
import { listApprovals } from "@/modules/approvals/server/queries"

export const metadata: Metadata = { title: "Rejected requests" }

export default async function Page() {
  const ctx = await requireBusiness()
  const rows = await listApprovals(ctx.active.business.id, ["rejected", "changes_requested", "cancelled"])
  return (
    <PageContainer>
      <PageHeader title="Rejected requests" description="Requests that were rejected, sent back for changes or withdrawn." />
      <ApprovalsTable rows={rows} currency={ctx.active.business.currency} caption="Rejected requests" empty="Nothing here yet." />
    </PageContainer>
  )
}
