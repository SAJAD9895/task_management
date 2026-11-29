import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Check, Circle, X } from "lucide-react"

import { Money } from "@/components/shared/money"
import { PageContainer, PageHeader } from "@/components/shared/page"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requireBusiness } from "@/lib/auth/dal"
import { formatDate, formatRelative, humanize } from "@/lib/format"
import { ApprovalDecision } from "@/modules/approvals/components/approval-decision"
import { canActOn, getApproval } from "@/modules/approvals/server/queries"
import { ENTITY_LABELS, entityHref } from "@/modules/approvals/types"

export const metadata: Metadata = { title: "Approval request" }

export default async function ApprovalDetailPage(props: PageProps<"/approvals/[id]">) {
  const { id } = await props.params
  const ctx = await requireBusiness()
  const r = await getApproval(id)
  if (!r) notFound()
  const link = entityHref(r.entityType, r.entityId)
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader
        title={r.title}
        description={`${ENTITY_LABELS[r.entityType] ?? humanize(r.entityType)} · requested by ${r.requesterName} on ${formatDate(r.createdAt)}`}
        actions={link ? <Button asChild variant="outline"><Link href={link}>Open record</Link></Button> : null}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-6">
          <Card>
            <CardHeader><CardTitle>Approval steps</CardTitle></CardHeader>
            <CardContent>
              <ol className="grid gap-3">
                {r.steps.map((s) => (
                  <li key={s.stepNumber} className="flex items-center gap-3 text-sm">
                    <span className="flex size-7 items-center justify-center rounded-full border">
                      {s.status === "approved" ? <Check className="size-4 text-success" aria-hidden /> : s.status === "rejected" ? <X className="size-4 text-destructive" aria-hidden /> : <Circle className="size-3 text-muted-foreground" aria-hidden />}
                    </span>
                    <span className="flex-1">
                      <span className="font-medium">{s.stepNumber}. {humanize(s.role)}</span>
                      {s.approverName ? <span className="text-muted-foreground"> — {s.approverName}{s.actedAt ? `, ${formatRelative(s.actedAt)}` : ""}</span> : null}
                    </span>
                    <StatusBadge status={s.status === "waiting" ? "draft" : s.status} label={humanize(s.status)} />
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>History</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid gap-3 text-sm">
                {r.actions.map((a) => (
                  <li key={a.id} className="grid gap-0.5 border-l-2 pl-3">
                    <span><span className="font-medium">{a.byName}</span> {humanize(a.action).toLowerCase()}{a.stepNumber ? ` (step ${a.stepNumber})` : ""}</span>
                    {a.comments ? <span className="text-muted-foreground">“{a.comments}”</span> : null}
                    <span className="text-xs text-muted-foreground">{formatRelative(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader><CardTitle>Decision</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1 text-sm">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={r.status} className="justify-self-start" />
            </div>
            {r.amount ? (
              <div className="grid gap-1 text-sm">
                <span className="text-muted-foreground">Amount</span>
                <Money amount={r.amount} currency={ctx.active.business.currency} className="text-lg font-semibold" />
              </div>
            ) : null}
            <ApprovalDecision requestId={r.id} canAct={canActOn(r, ctx)} canWithdraw={r.status === "pending" && r.requestedBy === ctx.user.id} />
            {r.status === "pending" && !canActOn(r, ctx) && r.requestedBy !== ctx.user.id ? (
              <p className="text-sm text-muted-foreground">Waiting for a {humanize(r.currentRole ?? "")}.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  )
}
