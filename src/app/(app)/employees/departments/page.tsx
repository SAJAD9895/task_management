import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { DepartmentsManager } from "@/modules/employees/components/departments-manager"
import { listDepartments } from "@/modules/employees/server/queries"

export const metadata: Metadata = { title: "Departments" }

export default async function DepartmentsPage() {
  const ctx = await requireBusiness()
  const canManage = hasPermission(ctx, "departments.manage")
  if (!canManage && !hasPermission(ctx, "members.view")) {
    return (
      <PageContainer>
        <PageHeader title="Departments" />
        <NoAccessState />
      </PageContainer>
    )
  }
  const departments = await listDepartments(ctx.active.business.id)
  return (
    <PageContainer>
      <PageHeader title="Departments" description="Organise employees into teams." />
      <DepartmentsManager departments={departments} canManage={canManage} />
    </PageContainer>
  )
}
