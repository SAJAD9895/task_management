"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Fragment } from "react"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { adminNavigation, findRoute, tenantNavigation } from "@/config/navigation"
import type { ShellVariant } from "./app-sidebar"

type TopbarProps = {
  variant: ShellVariant
  /** Session-dependent controls (notifications, user menu), streamed in by the server shell. */
  account: React.ReactNode
}

export function Topbar({ variant, account }: TopbarProps) {
  const pathname = usePathname()
  const route = findRoute(variant === "admin" ? adminNavigation : tenantNavigation, pathname)
  const root = variant === "admin" ? { title: "Platform", href: "/admin" } : { title: "Home", href: "/dashboard" }

  const crumbs: { title: string; href?: string }[] = []
  if (route?.section) crumbs.push({ title: route.section })
  if (route && route.href !== root.href) crumbs.push({ title: route.title })

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-surface/90 px-3 backdrop-blur supports-backdrop-filter:bg-surface/75 md:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mx-1 h-5 data-vertical:self-center" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className={crumbs.length ? "hidden sm:inline-flex" : undefined}>
            {crumbs.length ? (
              <BreadcrumbLink asChild>
                <Link href={root.href}>{root.title}</Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage>{route?.title ?? root.title}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1
            return (
              <Fragment key={crumb.title}>
                <BreadcrumbSeparator className={i === 0 ? "hidden sm:block" : undefined} />
                <BreadcrumbItem className={last ? "min-w-0" : "hidden md:inline-flex"}>
                  {last ? (
                    <BreadcrumbPage className="truncate">{crumb.title}</BreadcrumbPage>
                  ) : (
                    <span>{crumb.title}</span>
                  )}
                </BreadcrumbItem>
              </Fragment>
            )
          })}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex items-center gap-1">{account}</div>
    </header>
  )
}
