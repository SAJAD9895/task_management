import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/shared/page"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireUser } from "@/lib/auth/dal"
import { NewPasswordForm } from "@/modules/auth/components/new-password-form"
import { SignOutOthersButton } from "@/modules/auth/components/sign-out-others-button"

export const metadata: Metadata = { title: "Security" }

export default async function SecurityPage() {
  await requireUser("/settings/security")
  return (
    <PageContainer>
      <PageHeader title="Security" description="Your password and active sessions." />
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardContent className="max-w-xl">
          <NewPasswordForm />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Other sessions</CardTitle>
          <CardDescription>Sign out everywhere else, for example after using a shared computer.</CardDescription>
        </CardHeader>
        <CardContent>
          <SignOutOthersButton />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
