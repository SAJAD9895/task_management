import { AppShell } from "@/components/shell/app-shell"

/** Tenant application: Owner, Manager, Employee, Auditor. Auth gate added in Phase 2. */
export default function TenantLayout({ children }: LayoutProps<"/">) {
  return <AppShell variant="tenant">{children}</AppShell>
}
