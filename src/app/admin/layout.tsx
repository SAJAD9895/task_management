import type { Metadata } from "next"

import { AppShell } from "@/components/shell/app-shell"

export const metadata: Metadata = { title: { default: "Platform Admin", template: "%s · Platform Admin" } }

/**
 * Super Admin application. Separate from tenant administration: its own layout,
 * navigation and (Phase 2/9) a `platform_admins` gate. No tenant role grants access.
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AppShell variant="admin">{children}</AppShell>
}
