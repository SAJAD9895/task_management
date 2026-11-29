import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ModulePlaceholder } from "@/components/shared/module-placeholder"
import { adminNavigation, findRoute, placeholderSlugs } from "@/config/navigation"
import { requirePlatformAdmin } from "@/lib/auth/platform"

export function generateStaticParams() {
  return placeholderSlugs(adminNavigation, "/admin", ["/admin"])
}

async function resolve(props: PageProps<"/admin/[...slug]">) {
  const { slug } = await props.params
  return findRoute(adminNavigation, `/admin/${slug.join("/")}`)
}

export async function generateMetadata(props: PageProps<"/admin/[...slug]">): Promise<Metadata> {
  const route = await resolve(props)
  return { title: route?.title ?? "Not found" }
}

export default async function PlannedAdminPage(props: PageProps<"/admin/[...slug]">) {
  const route = await resolve(props)
  if (!route) notFound()
  await requirePlatformAdmin()
  return <ModulePlaceholder title={route.title} phase={route.phase} section={route.section} />
}
