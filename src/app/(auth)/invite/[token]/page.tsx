import type { Metadata } from "next"
import Link from "next/link"

import { FormMessage } from "@/components/shared/action-form"
import { Button } from "@/components/ui/button"
import { getCurrentUser } from "@/lib/auth/dal"
import { isSupabaseConfigured } from "@/lib/env"
import { formatDate } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"
import { signOut } from "@/modules/auth/server/actions"
import { SupabaseSetupNotice } from "@/modules/auth/components/setup-notice"
import { AcceptInvitationButton } from "@/modules/businesses/components/accept-invitation-button"
import { AuthCard } from "../../auth-card"

export const metadata: Metadata = { title: "Invitation", robots: { index: false } }

const UNAVAILABLE: Record<string, string> = {
  accepted: "This invitation has already been used.",
  revoked: "This invitation was cancelled. Ask the business for a new one.",
  expired: "This invitation has expired. Ask the business to send a new one.",
}

export default async function InvitePage(props: PageProps<"/invite/[token]">) {
  const { token } = await props.params
  if (!isSupabaseConfigured()) {
    return (
      <AuthCard title="Invitation">
        <SupabaseSetupNotice />
      </AuthCard>
    )
  }

  const supabase = await createClient()
  const [{ data }, user] = await Promise.all([supabase.rpc("get_invitation", { p_token: token }), getCurrentUser()])
  const invitation = data?.[0]

  if (!invitation) {
    return (
      <AuthCard title="Invitation not found" description="Check that you opened the full link from your invitation.">
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </AuthCard>
    )
  }

  const here = `/invite/${token}`
  const description = (
    <>
      You&apos;ve been invited to join <span className="font-medium text-foreground">{invitation.business_name}</span>{" "}
      as <span className="font-medium text-foreground">{invitation.role_name}</span>.
    </>
  )

  if (invitation.status !== "pending") {
    return (
      <AuthCard title={`Join ${invitation.business_name}`} description={description}>
        <FormMessage error={UNAVAILABLE[invitation.status] ?? UNAVAILABLE.expired} />
      </AuthCard>
    )
  }

  if (!user) {
    return (
      <AuthCard
        title={`Join ${invitation.business_name}`}
        description={description}
        footer={
          <span>
            Invitation for {invitation.email} · expires {formatDate(invitation.expires_at)}
          </span>
        }
      >
        <div className="grid gap-3">
          <Button asChild className="w-full">
            <Link href={`/register?next=${encodeURIComponent(here)}&email=${encodeURIComponent(invitation.email)}`}>
              Create an account
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href={`/login?next=${encodeURIComponent(here)}`}>I already have an account</Link>
          </Button>
        </div>
      </AuthCard>
    )
  }

  if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return (
      <AuthCard title={`Join ${invitation.business_name}`} description={description}>
        <div className="grid gap-4">
          <FormMessage
            error={`This invitation is for ${invitation.email}, but you're signed in as ${user.email}. Sign out and sign in with the invited address.`}
          />
          <form action={signOut}>
            <Button type="submit" variant="outline" className="w-full">
              Sign out
            </Button>
          </form>
        </div>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={`Join ${invitation.business_name}`}
      description={description}
      footer={<span>Expires {formatDate(invitation.expires_at)}</span>}
    >
      <AcceptInvitationButton token={token} businessName={invitation.business_name} />
    </AuthCard>
  )
}
