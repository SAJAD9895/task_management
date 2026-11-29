import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { NoAccessState } from "@/components/shared/states"
import { hasPermission, requireBusiness } from "@/lib/auth/dal"
import { InviteMemberDialog } from "@/modules/employees/components/invite-member-dialog"
import { MembersTable } from "@/modules/employees/components/members-table"
import { PendingInvitations } from "@/modules/employees/components/pending-invitations"
import { listDepartments, listMembers, listPendingInvitations, listRoles } from "@/modules/employees/server/queries"

export const metadata: Metadata = { title: "Employees" }

export default async function EmployeesPage() {
  const ctx = await requireBusiness()
  const title = "Employees"
  if (!hasPermission(ctx, "members.view")) {
    return (
      <PageContainer>
        <PageHeader title={title} />
        <NoAccessState />
      </PageContainer>
    )
  }

  const businessId = ctx.active.business.id
  const canManage = hasPermission(ctx, "members.manage")
  const [members, invitations, roles, departments] = await Promise.all([
    listMembers(businessId),
    canManage ? listPendingInvitations(businessId) : Promise.resolve([]),
    listRoles(businessId),
    listDepartments(businessId),
  ])
  const ownerAssignable = ctx.active.role.key === "owner"
  const roleOptions = roles
    .filter((r) => ownerAssignable || r.key !== "owner")
    .map((r) => ({ value: r.id, label: r.name }))
  const departmentOptions = departments.map((d) => ({ value: d.id, label: d.name }))

  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={`People with access to ${ctx.active.business.name}, their roles and departments.`}
        actions={canManage ? <InviteMemberDialog roles={roleOptions} departments={departmentOptions} /> : null}
      />
      <MembersTable
        members={members}
        roles={roleOptions}
        departments={departmentOptions}
        canManage={canManage}
        currentUserId={ctx.user.id}
      />
      {canManage ? <PendingInvitations invitations={invitations} /> : null}
    </PageContainer>
  )
}
