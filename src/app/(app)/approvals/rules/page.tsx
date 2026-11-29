import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { RulesManager } from "@/modules/approvals/components/rules-manager"
import { listRules } from "@/modules/approvals/server/queries"
import { listRoles } from "@/modules/employees/server/queries"

export const metadata: Metadata = { title: "Approval rules" }

export default async function ApprovalRulesPage() {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "approvals.configure")) {
    return (
      <PageContainer>
        <PageHeader title="Approval rules" />
        <NoAccessState />
      </PageContainer>
    )
  }
  const [rules, roles] = await Promise.all([listRules(ctx.active.business.id), listRoles(ctx.active.business.id)])
  return (
    <PageContainer>
      <PageHeader title="Approval rules" description="Which requests need approval, from whom, and in what order. The most specific matching rule applies." />
      <RulesManager rules={rules} roles={roles.map((r) => ({ key: r.key, name: r.name }))} currency={ctx.active.business.currency} canManage />
    </PageContainer>
  )
}
