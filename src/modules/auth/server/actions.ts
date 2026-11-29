"use server"

import { redirect } from "next/navigation"

import { fail, ok, validationFailure, type ActionResult } from "@/lib/actions"
import { safeNextPath } from "@/lib/auth/routes"
import { getCurrentUser } from "@/lib/auth/dal"
import { readPublicEnv } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"
import { forgotPasswordSchema, newPasswordSchema, signInSchema, signUpSchema } from "../schemas"

function appUrl() {
  return readPublicEnv()?.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
}

function notConfigured(): ActionResult<never> | null {
  return readPublicEnv() ? null : fail("Sign-in isn't available yet: Supabase is not configured for this environment.")
}

export async function signIn(input: unknown): Promise<ActionResult> {
  const blocked = notConfigured()
  if (blocked) return blocked
  const parsed = signInSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })
  if (error) {
    // One message for wrong email or wrong password: don't reveal which accounts exist.
    if (error.code === "email_not_confirmed")
      return fail("Confirm your email address first — check your inbox for the link.")
    return fail("Incorrect email or password.")
  }
  redirect(safeNextPath(parsed.data.next))
}

export async function signUp(input: unknown): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const blocked = notConfigured()
  if (blocked) return blocked
  const parsed = signUpSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const next = safeNextPath(parsed.data.next, "/onboarding")
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${appUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  })
  if (error) {
    if (error.code === "weak_password") return fail(error.message, { password: [error.message] })
    if (error.code === "over_email_send_rate_limit")
      return fail("Too many attempts. Please wait a minute and try again.")
    return fail("We couldn't create your account. Please try again.")
  }
  // With email confirmation on, Supabase returns no session (and, by design, does not
  // reveal whether the address was already registered).
  if (!data.session) return ok({ needsConfirmation: true })
  redirect(next)
}

export async function signOut(): Promise<void> {
  if (readPublicEnv()) {
    const supabase = await createClient()
    await supabase.auth.signOut({ scope: "local" })
  }
  redirect("/login")
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult> {
  const blocked = notConfigured()
  if (blocked) return blocked
  const parsed = forgotPasswordSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  const supabase = await createClient()
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl()}/auth/callback?next=/reset-password`,
  })
  // Same response whether or not the account exists.
  return ok(undefined, "If an account exists for that email, a reset link is on its way.")
}

export async function updatePassword(input: unknown): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  const user = await getCurrentUser()
  if (!user) return fail("Your reset link has expired. Request a new one.")

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    if (error.code === "same_password")
      return fail("Choose a password you haven't used here before.", { password: [error.message] })
    if (error.code === "weak_password") return fail(error.message, { password: [error.message] })
    return fail("We couldn't update your password. Please try again.")
  }
  return ok(undefined, "Password updated.")
}

/** Ends every other session for this user (other browsers and devices). */
export async function signOutOtherSessions(): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!user) return fail("You are signed out.")
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut({ scope: "others" })
  if (error) return fail("We couldn't sign out your other sessions. Please try again.")
  return ok(undefined, "Signed out of all other sessions.")
}
