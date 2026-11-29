import "server-only"

import { notFound } from "next/navigation"

import { isPlatformAdmin, requireUser } from "./dal"

/**
 * Gate for the Super Admin console. Non-admins get a 404 rather than a
 * "forbidden" so the console's existence is not advertised. No tenant role
 * (including Owner) grants platform access.
 */
export async function requirePlatformAdmin() {
  const user = await requireUser("/admin")
  if (!(await isPlatformAdmin())) notFound()
  return user
}
