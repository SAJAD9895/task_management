import type { Metadata } from "next"
import Link from "next/link"

import { FormMessage } from "@/components/shared/action-form"
import { isSupabaseConfigured } from "@/lib/env"
import { SupabaseSetupNotice } from "@/modules/auth/components/setup-notice"
import { SignInForm } from "@/modules/auth/components/sign-in-form"
import { AuthCard } from "../auth-card"

export const metadata: Metadata = { title: "Sign in" }

const ERRORS: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Please try again.",
}

export default async function LoginPage(props: PageProps<"/login">) {
  const params = await props.searchParams
  const next = typeof params.next === "string" ? params.next : undefined
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? ERRORS.link_invalid) : undefined
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : "/register"

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back. Sign in to continue to your business."
      footer={
        <span>
          New here?{" "}
          <Link href={registerHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <div className="grid gap-5">
        {isSupabaseConfigured() ? null : <SupabaseSetupNotice />}
        <FormMessage error={error} />
        <SignInForm next={next} />
      </div>
    </AuthCard>
  )
}
