import type { Metadata } from "next"
import Link from "next/link"

import { isSupabaseConfigured } from "@/lib/env"
import { SupabaseSetupNotice } from "@/modules/auth/components/setup-notice"
import { SignUpForm } from "@/modules/auth/components/sign-up-form"
import { AuthCard } from "../auth-card"

export const metadata: Metadata = { title: "Create account" }

export default async function RegisterPage(props: PageProps<"/register">) {
  const params = await props.searchParams
  const next = typeof params.next === "string" ? params.next : undefined
  const email = typeof params.email === "string" ? params.email : undefined
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login"

  return (
    <AuthCard
      title="Create your account"
      description="Set up your account, then create your business or accept an invitation."
      footer={
        <span>
          Already have an account?{" "}
          <Link href={loginHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <div className="grid gap-5">
        {isSupabaseConfigured() ? null : <SupabaseSetupNotice />}
        <SignUpForm next={next} defaultEmail={email} />
      </div>
    </AuthCard>
  )
}
