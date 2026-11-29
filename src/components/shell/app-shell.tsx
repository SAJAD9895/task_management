import { Suspense } from "react"
import { ShieldHalf } from "lucide-react"

import { Skeleton } from "@/components/ui/skeleton"
import { SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { getShellContext } from "@/lib/shell-context"
import { signOut } from "@/modules/auth/server/actions"
import { switchBusiness } from "@/modules/businesses/server/actions"
import { AppSidebar, SidebarNavMenu, SidebarNavSkeleton, type ShellVariant } from "./app-sidebar"
import { BusinessSwitcher } from "./business-switcher"
import { NotificationsMenu } from "./notifications-menu"
import { PersistedSidebarProvider } from "./persisted-sidebar-provider"
import { Topbar } from "./topbar"
import { UserMenu } from "./user-menu"
import { markNotificationsRead } from "@/modules/notifications/server/actions"
import { NotificationsRealtime } from "@/modules/notifications/components/realtime-refresh"

/*
 * Rendering model (Cache Components): the frame — sidebar, navigation, topbar —
 * is static and prerendered. Everything that depends on the session (memberships,
 * active business, user, notifications) streams in behind its own <Suspense>
 * boundary, so a slow session read never blocks the page or its children.
 */

function PlatformBadge() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="lg" className="pointer-events-none" tabIndex={-1}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-foreground text-background">
            <ShieldHalf className="size-4" aria-hidden />
          </span>
          <span className="grid flex-1 text-left leading-tight">
            <span className="truncate text-sm font-medium">Platform Admin</span>
            <span className="truncate text-xs text-muted-foreground">Super Admin console</span>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function SwitcherSkeleton() {
  return (
    <div className="flex h-12 items-center gap-2 p-2" aria-hidden>
      <Skeleton className="size-8 rounded-md" />
      <div className="grid flex-1 gap-1 group-data-[collapsible=icon]:hidden">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  )
}

async function TenantSwitcher() {
  const shell = await getShellContext()
  return (
    <BusinessSwitcher
      businesses={shell.businesses}
      activeBusinessId={shell.activeBusinessId}
      onSwitch={switchBusiness}
    />
  )
}

async function TenantNav() {
  const shell = await getShellContext()
  return <SidebarNavMenu variant="tenant" access={shell.access} />
}

async function AccountArea() {
  const shell = await getShellContext()
  return (
    <>
      {shell.user ? (
        <>
          <NotificationsRealtime userId={shell.user.id} />
          <NotificationsMenu notifications={shell.notifications} unreadCount={shell.unreadCount} onRead={markNotificationsRead} />
        </>
      ) : null}
      <UserMenu user={shell.user} onSignOut={signOut} />
    </>
  )
}

export function AppShell({ variant, children }: { variant: ShellVariant; children: React.ReactNode }) {
  const header =
    variant === "admin" ? (
      <PlatformBadge />
    ) : (
      <Suspense fallback={<SwitcherSkeleton />}>
        <TenantSwitcher />
      </Suspense>
    )

  return (
    <PersistedSidebarProvider>
      <AppSidebar
        header={header}
        nav={
          variant === "admin" ? (
            <SidebarNavMenu variant="admin" access="all" />
          ) : (
            <Suspense fallback={<SidebarNavSkeleton />}>
              <TenantNav />
            </Suspense>
          )
        }
      />
      <SidebarInset className="min-w-0 bg-background">
        <Topbar
          variant={variant}
          account={
            <Suspense fallback={<Skeleton className="size-8 rounded-full" aria-hidden />}>
              <AccountArea />
            </Suspense>
          }
        />
        <div className="flex flex-1 flex-col">{children}</div>
      </SidebarInset>
    </PersistedSidebarProvider>
  )
}
