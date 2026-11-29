"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { useMemo } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import {
  adminNavigation,
  filterNavigation,
  flattenNavigation,
  isActivePath,
  tenantNavigation,
  type NavAccess,
  type NavSection,
} from "@/config/navigation"

export type ShellVariant = "tenant" | "admin"

const NAVIGATION = { tenant: tenantNavigation, admin: adminNavigation } as const

type AppSidebarProps = {
  /** Rendered in the sidebar header — the business switcher or the platform badge. */
  header: React.ReactNode
  /** The navigation, usually <SidebarNavMenu> streamed in once access is known. */
  nav: React.ReactNode
}

export function AppSidebar({ header, nav }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">{header}</SidebarHeader>
      <SidebarContent className="gap-0 py-1">{nav}</SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

/**
 * Navigation filtered by the user's permissions. Receives plain access data
 * (icons are components and cannot cross the server/client boundary).
 * `access: null` shows every entry — used for the Super Admin console.
 */
export function SidebarNavMenu({ variant, access }: { variant: ShellVariant; access: NavAccess | "all" }) {
  const pathname = usePathname()
  const groups = useMemo(
    () => (access === "all" ? NAVIGATION[variant] : filterNavigation(NAVIGATION[variant], access)),
    [variant, access],
  )
  const allHrefs = useMemo(() => flattenNavigation(groups).map((r) => r.href), [groups])
  const isActive = (href: string) => isActivePath(pathname, href, allHrefs)

  return (
    <nav aria-label={variant === "admin" ? "Platform navigation" : "Main navigation"} className="flex flex-col">
      {groups.map((group, index) => (
        <SidebarGroup key={group.label ?? index}>
          {group.label ? (
            // In the icon rail the label is invisible but still overlaps the item above; let clicks through.
            <SidebarGroupLabel className="group-data-[collapsible=icon]:pointer-events-none">
              {group.label}
            </SidebarGroupLabel>
          ) : null}
          <SidebarMenu>
            {group.sections.map((section) => (
              <NavSectionItem key={section.title} section={section} isActive={isActive} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  )
}

/** Placeholder rows while access is being resolved (fixed widths: prerender-safe). */
const SKELETON_WIDTHS = ["70%", "55%", "80%", "60%", "75%", "50%", "65%", "85%", "58%"]

export function SidebarNavSkeleton() {
  return (
    <div className="grid gap-1 p-2" aria-hidden>
      {SKELETON_WIDTHS.map((width, i) => (
        <div key={i} className="flex h-8 items-center gap-2 rounded-md px-2">
          <Skeleton className="size-4 rounded-md" />
          <Skeleton className="h-4 group-data-[collapsible=icon]:hidden" style={{ width }} />
        </div>
      ))}
    </div>
  )
}

function NavSectionItem({ section, isActive }: { section: NavSection; isActive: (href: string) => boolean }) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const Icon = section.icon
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false)
  }

  if (!section.items?.length && section.href) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton asChild isActive={isActive(section.href)} tooltip={section.title}>
          <Link href={section.href} onClick={closeMobile}>
            <Icon aria-hidden />
            <span>{section.title}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    )
  }

  const items = section.items ?? []
  const sectionActive = items.some((item) => isActive(item.href))

  // Collapsed icon rail: show children in a flyout so every page stays one click away.
  if (state === "collapsed" && !isMobile) {
    return (
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton isActive={sectionActive} tooltip={section.title} aria-label={section.title}>
              <Icon aria-hidden />
              <span>{section.title}</span>
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-52">
            <DropdownMenuLabel className="text-xs text-muted-foreground">{section.title}</DropdownMenuLabel>
            {items.map((item) => (
              <DropdownMenuItem key={item.href} asChild>
                <Link href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
                  {item.title}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    )
  }

  return (
    <Collapsible asChild defaultOpen={sectionActive} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip={section.title}>
            <Icon aria-hidden />
            <span>{section.title}</span>
            <ChevronRight
              aria-hidden
              className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90"
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {items.map((item) => (
              <SidebarMenuSubItem key={item.href}>
                <SidebarMenuSubButton asChild isActive={isActive(item.href)}>
                  <Link href={item.href} onClick={closeMobile} aria-current={isActive(item.href) ? "page" : undefined}>
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  )
}
