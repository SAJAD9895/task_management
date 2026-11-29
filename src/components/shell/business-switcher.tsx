"use client"

import Link from "next/link"
import { Building2, Check, ChevronsUpDown, Plus } from "lucide-react"
import { useTransition } from "react"
import { toast } from "sonner"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { initials } from "@/lib/format"
import { ROLE_LABELS, type ShellBusiness } from "./types"

type BusinessSwitcherProps = {
  businesses: ShellBusiness[]
  activeBusinessId: string | null
  /**
   * Server Action called with the chosen business id. It re-checks membership on
   * the server; the id is never trusted on its own.
   */
  onSwitch?: (businessId: string) => Promise<{ ok: boolean; error?: string } | void>
}

function BusinessMark({ business }: { business: ShellBusiness | undefined }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
      {business ? initials(business.name) : <Building2 className="size-4" aria-hidden />}
    </span>
  )
}

export function BusinessSwitcher({ businesses, activeBusinessId, onSwitch }: BusinessSwitcherProps) {
  const { isMobile } = useSidebar()
  const [pending, startTransition] = useTransition()
  const choose = (businessId: string) => {
    if (!onSwitch) return
    startTransition(async () => {
      const result = await onSwitch(businessId)
      if (result && !result.ok) toast.error(result.error ?? "Couldn't switch business.")
    })
  }
  const active = businesses.find((b) => b.id === activeBusinessId) ?? businesses[0]

  if (businesses.length === 0) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" asChild tooltip="Create a business">
            <Link href="/businesses/new">
              <BusinessMark business={undefined} />
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">No business yet</span>
                <span className="truncate text-xs text-muted-foreground">Create or join one</span>
              </span>
              <Plus className="ml-auto size-4 text-muted-foreground" aria-hidden />
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={`Current business: ${active?.name}. Switch business`}
              aria-busy={pending || undefined}
              className="data-[state=open]:bg-sidebar-accent"
            >
              <BusinessMark business={active} />
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{active?.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {active ? (active.roleName ?? ROLE_LABELS[active.role]) : ""}
                </span>
              </span>
              <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">Your businesses</DropdownMenuLabel>
            {businesses.map((business) => {
              const isActive = business.id === active?.id
              return (
                <DropdownMenuItem
                  key={business.id}
                  disabled={pending}
                  onSelect={() => {
                    if (!isActive) choose(business.id)
                  }}
                  className="gap-2"
                >
                  <span className="flex size-6 items-center justify-center rounded border text-[10px] font-semibold">
                    {initials(business.name)}
                  </span>
                  <span className="flex-1 truncate">{business.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {business.roleName ?? ROLE_LABELS[business.role]}
                  </span>
                  {isActive ? <Check className="size-4" aria-label="Current business" /> : null}
                </DropdownMenuItem>
              )
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="gap-2">
              <Link href="/businesses/new">
                <Plus className="size-4" aria-hidden />
                Create business
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
