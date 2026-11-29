import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  type LucideIcon,
  Settings,
  ShieldCheck,
  ListChecks,
  Users,
  Wallet,
  Activity,
  LifeBuoy,
  Receipt,
  UserCog,
  Layers,
} from "lucide-react"

import { can, type Permission } from "./permissions"

/**
 * Single source of truth for both application shells.
 *
 * `phase` records which blueprint phase delivers the screen (docs/BLUEPRINT.md §12).
 * Routes whose phase has not shipped render an honest "not built yet" page via the
 * catch-all route, so navigation never dead-ends and never shows fake data.
 *
 * `permission` hides an entry from users who hold none of the listed permissions.
 * Hiding is convenience only — pages, Server Actions and RLS enforce access.
 */
export type Phase = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

/** Highest blueprint phase whose screens are built. Later phases render placeholders. */
export const COMPLETED_PHASE: Phase = 2

export type NavLink = {
  title: string
  href: string
  phase: Phase
  description?: string
  /** Visible when the user holds ANY of these. Omit for everyone. */
  permission?: Permission | Permission[]
}

export type NavSection = {
  title: string
  icon: LucideIcon
  /** Direct link (e.g. Dashboard) when the section has no children. */
  href?: string
  phase?: Phase
  description?: string
  permission?: Permission | Permission[]
  items?: NavLink[]
}

export type NavGroup = {
  label?: string
  sections: NavSection[]
}

export const tenantNavigation: NavGroup[] = [
  {
    sections: [
      {
        title: "Dashboard",
        icon: LayoutDashboard,
        href: "/dashboard",
        phase: 3,
        description: "What is happening in the business today.",
      },
    ],
  },
  {
    label: "Operations",
    sections: [
      {
        title: "Task Management",
        icon: ListChecks,
        items: [
          { title: "All Tasks", href: "/tasks", phase: 4 },
          { title: "My Tasks", href: "/tasks/mine", phase: 4 },
          { title: "Team Tasks", href: "/tasks/team", phase: 4, permission: "tasks.view_all" },
          { title: "Projects", href: "/tasks/projects", phase: 4 },
          { title: "Calendar", href: "/tasks/calendar", phase: 4 },
          { title: "Task Reports", href: "/tasks/reports", phase: 4, permission: "reports.view" },
        ],
      },
      {
        title: "Daily Finance",
        icon: Wallet,
        items: [
          { title: "Finance Overview", href: "/finance", phase: 5, permission: "finance.view" },
          { title: "Income", href: "/finance/income", phase: 5, permission: ["finance.view", "finance.create"] },
          { title: "Expenses", href: "/finance/expenses", phase: 5, permission: ["finance.view", "finance.create"] },
          { title: "Accounts", href: "/finance/accounts", phase: 5, permission: ["finance.view", "finance.manage"] },
          { title: "Transfers", href: "/finance/transfers", phase: 5, permission: ["finance.view", "finance.manage"] },
          {
            title: "Daily Closing",
            href: "/finance/daily-closing",
            phase: 5,
            permission: ["finance.view", "finance.manage"],
          },
          { title: "Transactions", href: "/finance/transactions", phase: 5, permission: "finance.view" },
          {
            title: "Financial Reports",
            href: "/finance/reports",
            phase: 5,
            permission: ["finance.view", "reports.view"],
          },
        ],
      },
      {
        title: "Inventory",
        icon: Boxes,
        items: [
          {
            title: "Products",
            href: "/inventory/products",
            phase: 6,
            permission: ["inventory.view", "inventory.operate", "inventory.manage"],
          },
          {
            title: "Categories",
            href: "/inventory/categories",
            phase: 6,
            permission: ["inventory.view", "inventory.manage"],
          },
          {
            title: "Warehouses",
            href: "/inventory/warehouses",
            phase: 6,
            permission: ["inventory.view", "inventory.manage"],
          },
          {
            title: "Stock Management",
            href: "/inventory/stock",
            phase: 6,
            permission: ["inventory.view", "inventory.operate", "inventory.manage"],
          },
          {
            title: "Stock Movements",
            href: "/inventory/movements",
            phase: 6,
            permission: ["inventory.view", "inventory.operate", "inventory.manage"],
          },
          {
            title: "Stock Adjustments",
            href: "/inventory/adjustments",
            phase: 6,
            permission: ["inventory.operate", "inventory.manage"],
          },
          {
            title: "Inventory Audits",
            href: "/inventory/audits",
            phase: 6,
            permission: ["inventory.manage", "audit.view"],
          },
        ],
      },
    ],
  },
  {
    label: "Control",
    sections: [
      {
        title: "Approvals",
        icon: ClipboardCheck,
        items: [
          {
            title: "Pending Approvals",
            href: "/approvals",
            phase: 7,
            permission: ["approvals.act", "approvals.configure"],
          },
          {
            title: "Approved Requests",
            href: "/approvals/approved",
            phase: 7,
            permission: ["approvals.act", "approvals.configure"],
          },
          {
            title: "Rejected Requests",
            href: "/approvals/rejected",
            phase: 7,
            permission: ["approvals.act", "approvals.configure"],
          },
          { title: "Approval Rules", href: "/approvals/rules", phase: 7, permission: "approvals.configure" },
        ],
      },
      {
        title: "Auditing",
        icon: ShieldCheck,
        items: [
          { title: "Audit Dashboard", href: "/auditing", phase: 8, permission: "audit.view" },
          { title: "Financial Auditing", href: "/auditing/financial", phase: 8, permission: "audit.view" },
          { title: "Employee Activity", href: "/auditing/activity", phase: 8, permission: "audit.view" },
          { title: "Inventory Auditing", href: "/auditing/inventory", phase: 8, permission: "audit.view" },
          { title: "Audit Logs", href: "/auditing/logs", phase: 8, permission: "audit.view" },
          { title: "Fraud Alerts", href: "/auditing/alerts", phase: 8, permission: "audit.view" },
          { title: "Audit Findings", href: "/auditing/findings", phase: 8, permission: ["audit.view", "audit.manage"] },
        ],
      },
      {
        title: "Reports",
        icon: BarChart3,
        items: [
          { title: "Task Reports", href: "/reports/tasks", phase: 4, permission: "reports.view" },
          { title: "Financial Reports", href: "/reports/financial", phase: 5, permission: "reports.view" },
          { title: "Inventory Reports", href: "/reports/inventory", phase: 6, permission: "reports.view" },
          { title: "Employee Reports", href: "/reports/employees", phase: 8, permission: "reports.view" },
          { title: "Audit Reports", href: "/reports/audit", phase: 8, permission: ["reports.view", "audit.view"] },
        ],
      },
    ],
  },
  {
    label: "Organization",
    sections: [
      {
        title: "Employees",
        icon: Users,
        items: [
          { title: "Employee List", href: "/employees", phase: 2, permission: "members.view" },
          {
            title: "Departments",
            href: "/employees/departments",
            phase: 2,
            permission: ["members.view", "departments.manage"],
          },
          { title: "Roles and Permissions", href: "/employees/roles", phase: 2, permission: "roles.manage" },
        ],
      },
      {
        title: "Settings",
        icon: Settings,
        items: [
          { title: "Business Profile", href: "/settings/profile", phase: 2, permission: "business.manage" },
          { title: "Business Settings", href: "/settings/business", phase: 2, permission: "business.manage" },
          { title: "Financial Settings", href: "/settings/financial", phase: 5, permission: "finance.manage" },
          { title: "Categories", href: "/settings/categories", phase: 5, permission: "finance.manage" },
          { title: "Notifications", href: "/settings/notifications", phase: 7 },
          { title: "Security", href: "/settings/security", phase: 2 },
        ],
      },
    ],
  },
]

export const adminNavigation: NavGroup[] = [
  {
    sections: [
      {
        title: "Platform Dashboard",
        icon: LayoutDashboard,
        href: "/admin",
        phase: 9,
        description: "Health and growth of the whole platform.",
      },
    ],
  },
  {
    label: "Tenants",
    sections: [
      {
        title: "Businesses",
        icon: Building2,
        items: [
          { title: "All Businesses", href: "/admin/businesses", phase: 9 },
          { title: "Business Details", href: "/admin/businesses/details", phase: 9 },
        ],
      },
      { title: "Platform Users", icon: UserCog, href: "/admin/users", phase: 9 },
    ],
  },
  {
    label: "Revenue",
    sections: [
      { title: "Subscription Plans", icon: Layers, href: "/admin/plans", phase: 9 },
      { title: "Subscriptions", icon: Receipt, href: "/admin/subscriptions", phase: 9 },
      {
        title: "Billing",
        icon: CreditCard,
        items: [
          { title: "Billing", href: "/admin/billing", phase: 9 },
          { title: "Payments", href: "/admin/payments", phase: 9 },
        ],
      },
    ],
  },
  {
    label: "Platform",
    sections: [
      { title: "Platform Settings", icon: Settings, href: "/admin/settings", phase: 9 },
      { title: "System Monitoring", icon: Activity, href: "/admin/monitoring", phase: 9 },
      { title: "Support Management", icon: LifeBuoy, href: "/admin/support", phase: 9 },
    ],
  },
]

/** Pages reachable from the shell (user menu, switcher) that are not sidebar items. */
export const auxiliaryRoutes: NavLink[] = [
  { title: "My Profile", href: "/profile", phase: 2 },
  { title: "Create Business", href: "/businesses/new", phase: 2 },
  { title: "Notifications", href: "/notifications", phase: 7 },
]

export type ResolvedRoute = NavLink & { section?: string }

export function flattenNavigation(groups: NavGroup[]): ResolvedRoute[] {
  const routes: ResolvedRoute[] = []
  for (const group of groups) {
    for (const section of group.sections) {
      if (section.href && section.phase) {
        routes.push({
          title: section.title,
          href: section.href,
          phase: section.phase,
          description: section.description,
        })
      }
      for (const item of section.items ?? []) {
        routes.push({ ...item, section: section.title })
      }
    }
  }
  return routes
}

export function findRoute(groups: NavGroup[], pathname: string): ResolvedRoute | undefined {
  const all = [...flattenNavigation(groups), ...auxiliaryRoutes]
  return all.find((route) => route.href === pathname)
}

/** Active when the path is the link itself or a nested page under it (longest match wins). */
export function isActivePath(pathname: string, href: string, allHrefs: string[]): boolean {
  if (pathname === href) return true
  if (!pathname.startsWith(`${href}/`)) return false
  // A more specific sibling link that also matches takes precedence.
  return !allHrefs.some(
    (other) =>
      other !== href && other.startsWith(`${href}/`) && (pathname === other || pathname.startsWith(`${other}/`)),
  )
}

/**
 * Static params for a catch-all placeholder route: every not-yet-built path under
 * `base`, minus paths that have a dedicated page of their own.
 */
export function placeholderSlugs(groups: NavGroup[], base: string, dedicated: string[]): { slug: string[] }[] {
  const prefix = base === "/" ? "/" : `${base}/`
  return [...flattenNavigation(groups), ...(base === "/" ? auxiliaryRoutes : [])]
    .filter((route) => route.phase > COMPLETED_PHASE) // built phases have real pages
    .map((route) => route.href)
    .filter((href) => href.startsWith(prefix) && !dedicated.includes(href))
    .map((href) => ({ slug: href.slice(prefix.length).split("/") }))
}

export type NavAccess = { roleKey: string; permissions: readonly string[] } | null

function visible(permission: Permission | Permission[] | undefined, access: NavAccess): boolean {
  if (!permission) return true
  return can(access, permission)
}

/** Navigation filtered to what the user may see. Sections without visible items disappear. */
export function filterNavigation(groups: NavGroup[], access: NavAccess): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      sections: group.sections
        .filter((section) => visible(section.permission, access))
        .map((section) =>
          section.items
            ? { ...section, items: section.items.filter((item) => visible(item.permission, access)) }
            : section,
        )
        .filter((section) => !section.items || section.items.length > 0),
    }))
    .filter((group) => group.sections.length > 0)
}
