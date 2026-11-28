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

/**
 * Single source of truth for both application shells.
 *
 * `phase` records which blueprint phase delivers the screen (docs/BLUEPRINT.md §12).
 * Routes whose phase has not shipped render an honest "not built yet" page via the
 * catch-all route, so navigation never dead-ends and never shows fake data.
 *
 * Permission gating of items is added in Phase 2 (`permission` key).
 */
export type Phase = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export type NavLink = {
  title: string
  href: string
  phase: Phase
  description?: string
}

export type NavSection = {
  title: string
  icon: LucideIcon
  /** Direct link (e.g. Dashboard) when the section has no children. */
  href?: string
  phase?: Phase
  description?: string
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
          { title: "Team Tasks", href: "/tasks/team", phase: 4 },
          { title: "Projects", href: "/tasks/projects", phase: 4 },
          { title: "Calendar", href: "/tasks/calendar", phase: 4 },
          { title: "Task Reports", href: "/tasks/reports", phase: 4 },
        ],
      },
      {
        title: "Daily Finance",
        icon: Wallet,
        items: [
          { title: "Finance Overview", href: "/finance", phase: 5 },
          { title: "Income", href: "/finance/income", phase: 5 },
          { title: "Expenses", href: "/finance/expenses", phase: 5 },
          { title: "Accounts", href: "/finance/accounts", phase: 5 },
          { title: "Transfers", href: "/finance/transfers", phase: 5 },
          { title: "Daily Closing", href: "/finance/daily-closing", phase: 5 },
          { title: "Transactions", href: "/finance/transactions", phase: 5 },
          { title: "Financial Reports", href: "/finance/reports", phase: 5 },
        ],
      },
      {
        title: "Inventory",
        icon: Boxes,
        items: [
          { title: "Products", href: "/inventory/products", phase: 6 },
          { title: "Categories", href: "/inventory/categories", phase: 6 },
          { title: "Warehouses", href: "/inventory/warehouses", phase: 6 },
          { title: "Stock Management", href: "/inventory/stock", phase: 6 },
          { title: "Stock Movements", href: "/inventory/movements", phase: 6 },
          { title: "Stock Adjustments", href: "/inventory/adjustments", phase: 6 },
          { title: "Inventory Audits", href: "/inventory/audits", phase: 6 },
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
          { title: "Pending Approvals", href: "/approvals", phase: 7 },
          { title: "Approved Requests", href: "/approvals/approved", phase: 7 },
          { title: "Rejected Requests", href: "/approvals/rejected", phase: 7 },
          { title: "Approval Rules", href: "/approvals/rules", phase: 7 },
        ],
      },
      {
        title: "Auditing",
        icon: ShieldCheck,
        items: [
          { title: "Audit Dashboard", href: "/auditing", phase: 8 },
          { title: "Financial Auditing", href: "/auditing/financial", phase: 8 },
          { title: "Employee Activity", href: "/auditing/activity", phase: 8 },
          { title: "Inventory Auditing", href: "/auditing/inventory", phase: 8 },
          { title: "Audit Logs", href: "/auditing/logs", phase: 8 },
          { title: "Fraud Alerts", href: "/auditing/alerts", phase: 8 },
          { title: "Audit Findings", href: "/auditing/findings", phase: 8 },
        ],
      },
      {
        title: "Reports",
        icon: BarChart3,
        items: [
          { title: "Task Reports", href: "/reports/tasks", phase: 4 },
          { title: "Financial Reports", href: "/reports/financial", phase: 5 },
          { title: "Inventory Reports", href: "/reports/inventory", phase: 6 },
          { title: "Employee Reports", href: "/reports/employees", phase: 8 },
          { title: "Audit Reports", href: "/reports/audit", phase: 8 },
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
          { title: "Employee List", href: "/employees", phase: 2 },
          { title: "Departments", href: "/employees/departments", phase: 2 },
          { title: "Roles and Permissions", href: "/employees/roles", phase: 2 },
        ],
      },
      {
        title: "Settings",
        icon: Settings,
        items: [
          { title: "Business Profile", href: "/settings/profile", phase: 2 },
          { title: "Business Settings", href: "/settings/business", phase: 2 },
          { title: "Financial Settings", href: "/settings/financial", phase: 5 },
          { title: "Categories", href: "/settings/categories", phase: 5 },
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
 * Static params for a catch-all placeholder route: every known path under `base`,
 * minus paths that have a dedicated page of their own.
 */
export function placeholderSlugs(groups: NavGroup[], base: string, dedicated: string[]): { slug: string[] }[] {
  const prefix = base === "/" ? "/" : `${base}/`
  return [...flattenNavigation(groups), ...(base === "/" ? auxiliaryRoutes : [])]
    .map((route) => route.href)
    .filter((href) => href.startsWith(prefix) && !dedicated.includes(href))
    .map((href) => ({ slug: href.slice(prefix.length).split("/") }))
}
