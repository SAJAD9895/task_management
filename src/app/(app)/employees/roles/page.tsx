import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { RolesManager } from "@/modules/employees/components/roles-manager"
import { listRoles } from "@/modules/employees/server/queries"

export const metadata: Metadata = { title: "Roles and permissions" }

export default async function RolesPage() {
  const ctx = await requireBusiness()
  if (!hasPermission(ctx, "roles.manage")) {
    return (
      <PageContainer>
        <PageHeader title="Roles and permissions" />
        <NoAccessState />
      </PageContainer>
    )
  }
  const roles = await listRoles(ctx.active.business.id)
  return (
    <PageContainer>
      <PageHeader
        title="Roles and permissions"
        description="What each role can see and do in this business. The Owner role always has full access."
      />
      <RolesManager roles={roles} canManage />
    </PageContainer>
  )
}
