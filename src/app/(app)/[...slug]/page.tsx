import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ModulePlaceholder } from "@/components/shared/module-placeholder"
import { findRoute, placeholderSlugs, tenantNavigation } from "@/config/navigation"
import { requireBusiness } from "@/lib/auth/dal"

/**
 * Catch-all for tenant routes that are in the navigation but not built yet.
 * Real module pages are more specific routes and take precedence automatically.
 * Unknown paths still 404. Requires a signed-in member of an active business.
 *
 * Prerender every planned page; dedicated pages (e.g. /dashboard) are excluded.
 * Unknown paths call notFound() after the static shell has streamed, so (by design
 * with Cache Components) they keep a 200 status but render the not-found UI with noindex.
 */
export function generateStaticParams() {
  return placeholderSlugs(tenantNavigation, "/", ["/dashboard"])
}

async function resolve(props: PageProps<"/[...slug]">) {
  const { slug } = await props.params
  return findRoute(tenantNavigation, `/${slug.join("/")}`)
}

export async function generateMetadata(props: PageProps<"/[...slug]">): Promise<Metadata> {
  const route = await resolve(props)
  return { title: route?.title ?? "Not found" }
}

export default async function PlannedModulePage(props: PageProps<"/[...slug]">) {
  const route = await resolve(props)
  if (!route) notFound()
  await requireBusiness()
  return (
    <ModulePlaceholder
      title={route.title}
      phase={route.phase}
      section={route.section}
      description={route.description}
    />
  )
}
