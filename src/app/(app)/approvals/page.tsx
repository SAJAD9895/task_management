import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireBusiness } from "@/lib/auth/dal"
import { ApprovalsTable } from "@/modules/approvals/components/approvals-table"
import { canActOn, listApprovals } from "@/modules/approvals/server/queries"

export const metadata: Metadata = { title: "Pending approvals" }

export default async function PendingApprovalsPage() {
  const ctx = await requireBusiness()
  const pending = await listApprovals(ctx.active.business.id, ["pending"])
  const forMe = pending.filter((r) => canActOn(r, ctx))
  const mine = pending.filter((r) => r.requestedBy === ctx.user.id)
  const others = pending.filter((r) => !forMe.includes(r) && !mine.includes(r))
  const currency = ctx.active.business.currency
  return (
    <PageContainer>
      <PageHeader title="Pending approvals" description="Requests waiting for a decision. Steps run in order; you can't approve your own requests." />
      <Card>
        <CardHeader>
          <CardTitle>Waiting for you</CardTitle>
          <CardDescription>The current step needs your role.</CardDescription>
        </CardHeader>
        <CardContent>
          <ApprovalsTable rows={forMe} currency={currency} caption="Waiting for you" empty="Nothing needs your decision right now." />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Your requests</CardTitle>
        </CardHeader>
        <CardContent>
          <ApprovalsTable rows={mine} currency={currency} caption="Your pending requests" empty="You have no pending requests." />
        </CardContent>
      </Card>
      {others.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Other pending requests</CardTitle>
            <CardDescription>Waiting for someone else.</CardDescription>
          </CardHeader>
          <CardContent>
            <ApprovalsTable rows={others} currency={currency} caption="Other pending requests" empty="" />
          </CardContent>
        </Card>
      ) : null}
    </PageContainer>
  )
}
