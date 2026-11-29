/**
 * Permission catalog — mirrors `public.permission_catalog` and
 * `private.default_role_permissions` in supabase/migrations. A database test
 * (supabase/tests/catalog.test.ts) fails if the two drift apart.
 *
 * The database is the authority (RLS + RPC checks). This file drives UI hiding
 * and early server-side rejection with friendly messages.
 */
export const PERMISSIONS = [
  { key: "business.manage", module: "settings", label: "Manage business profile and settings" },
  { key: "members.view", module: "employees", label: "View employees" },
  { key: "members.manage", module: "employees", label: "Invite and manage employees" },
  { key: "departments.manage", module: "employees", label: "Manage departments" },
  { key: "roles.manage", module: "employees", label: "Manage roles and permissions" },
  { key: "tasks.view_all", module: "tasks", label: "View all tasks" },
  { key: "tasks.manage", module: "tasks", label: "Create, assign and review tasks" },
  { key: "finance.view", module: "finance", label: "View financial records" },
  { key: "finance.create", module: "finance", label: "Record income and expenses" },
  { key: "finance.approve", module: "finance", label: "Approve financial transactions" },
  { key: "finance.manage", module: "finance", label: "Manage accounts, categories and closings" },
  { key: "inventory.view", module: "inventory", label: "View inventory" },
  { key: "inventory.operate", module: "inventory", label: "Receive, issue and transfer stock" },
  { key: "inventory.manage", module: "inventory", label: "Manage products, warehouses and adjustments" },
  { key: "approvals.act", module: "approvals", label: "Act on approval requests" },
  { key: "approvals.configure", module: "approvals", label: "Configure approval rules" },
  { key: "audit.view", module: "auditing", label: "View audit logs and employee activity" },
  { key: "audit.manage", module: "auditing", label: "Record findings and investigate alerts" },
  { key: "reports.view", module: "reports", label: "View reports" },
] as const

export type Permission = (typeof PERMISSIONS)[number]["key"]

export const PERMISSION_MODULES: Record<string, string> = {
  settings: "Settings",
  employees: "Employees",
  tasks: "Task Management",
  finance: "Daily Finance",
  inventory: "Inventory",
  approvals: "Approvals",
  auditing: "Auditing",
  reports: "Reports",
}

export const SYSTEM_ROLE_KEYS = ["owner", "manager", "employee", "auditor"] as const
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number]

export const DEFAULT_ROLE_PERMISSIONS: Record<Exclude<SystemRoleKey, "owner">, Permission[]> = {
  manager: [
    "members.view",
    "tasks.view_all",
    "tasks.manage",
    "finance.view",
    "finance.create",
    "finance.approve",
    "inventory.view",
    "inventory.operate",
    "approvals.act",
    "reports.view",
  ],
  employee: ["finance.create", "inventory.operate"],
  auditor: ["members.view", "finance.view", "inventory.view", "audit.view", "audit.manage", "reports.view"],
}

const KNOWN = new Set<string>(PERMISSIONS.map((p) => p.key))

export function isPermission(value: string): value is Permission {
  return KNOWN.has(value)
}

/** Owners implicitly hold every permission (matches private.has_permission). */
export function can(
  access: { roleKey: string; permissions: readonly string[] } | null | undefined,
  permission: Permission | readonly Permission[],
): boolean {
  if (!access) return false
  if (access.roleKey === "owner") return true
  const wanted = typeof permission === "string" ? [permission] : permission
  return wanted.some((p) => access.permissions.includes(p))
}
