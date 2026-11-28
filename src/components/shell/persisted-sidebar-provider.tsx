"use client"

import { useState, useSyncExternalStore } from "react"

import { SidebarProvider } from "@/components/ui/sidebar"

const COOKIE = "sidebar_state"

// The cookie is written by SidebarProvider itself on every toggle; we only read it.
const subscribe = () => () => {}
const readCookie = () => !document.cookie.split("; ").includes(`${COOKIE}=false`)
const serverSnapshot = () => true

/**
 * Restores the user's collapsed/expanded preference on the client.
 *
 * Reading the cookie on the server would make the whole layout request-dependent
 * and block the prerendered static shell (Cache Components). Reading it here keeps
 * the sidebar frame static: the server renders expanded, and hydration switches
 * to the saved state before the user can interact.
 */
export function PersistedSidebarProvider({ children }: { children: React.ReactNode }) {
  const saved = useSyncExternalStore(subscribe, readCookie, serverSnapshot)
  const [override, setOverride] = useState<boolean | null>(null)

  return (
    <SidebarProvider open={override ?? saved} onOpenChange={setOverride}>
      {children}
    </SidebarProvider>
  )
}
