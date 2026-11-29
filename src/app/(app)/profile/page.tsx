import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireUser } from "@/lib/auth/dal"
import { UserProfileForm } from "@/modules/settings/components/settings-forms"

export const metadata: Metadata = { title: "My profile" }

export default async function ProfilePage() {
  const user = await requireUser("/profile")
  return (
    <PageContainer>
      <PageHeader title="My profile" description="Your personal details, shared across every business you belong to." />
      <Card>
        <CardHeader>
          <CardTitle>Personal details</CardTitle>
          <CardDescription>Your name appears on tasks, approvals and records you create.</CardDescription>
        </CardHeader>
        <CardContent>
          <UserProfileForm fullName={user.fullName} email={user.email} />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
