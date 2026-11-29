import { describe, expect, it } from "vitest"

import {
  adminNavigation,
  auxiliaryRoutes,
  findRoute,
  flattenNavigation,
  filterNavigation,
  isActivePath,
  placeholderSlugs,
  tenantNavigation,
} from "@/config/navigation"

const tenantRoutes = flattenNavigation(tenantNavigation)
const adminRoutes = flattenNavigation(adminNavigation)

describe("navigation config", () => {
  it("covers every module section from the blueprint", () => {
    const sections = tenantNavigation.flatMap((g) => g.sections.map((s) => s.title))
    expect(sections).toEqual([
      "Dashboard",
      "Task Management",
      "Daily Finance",
      "Inventory",
      "Approvals",
      "Auditing",
      "Reports",
      "Employees",
      "Settings",
    ])
  })

  it("has unique hrefs across tenant, admin and auxiliary routes", () => {
    const hrefs = [...tenantRoutes, ...adminRoutes, ...auxiliaryRoutes].map((r) => r.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it("keeps the Super Admin app under /admin and out of the tenant app", () => {
    expect(adminRoutes.every((r) => r.href === "/admin" || r.href.startsWith("/admin/"))).toBe(true)
    expect(tenantRoutes.some((r) => r.href.startsWith("/admin"))).toBe(false)
  })

  it("assigns every route to a delivery phase", () => {
    for (const route of [...tenantRoutes, ...adminRoutes]) {
      expect(route.phase, route.href).toBeGreaterThanOrEqual(2)
    }
  })

  it("resolves routes with their section for breadcrumbs", () => {
    expect(findRoute(tenantNavigation, "/finance/daily-closing")).toMatchObject({
      title: "Daily Closing",
      section: "Daily Finance",
      phase: 5,
    })
    expect(findRoute(tenantNavigation, "/does-not-exist")).toBeUndefined()
  })
})

describe("isActivePath", () => {
  const hrefs = tenantRoutes.map((r) => r.href)

  it("matches the exact page", () => {
    expect(isActivePath("/tasks/mine", "/tasks/mine", hrefs)).toBe(true)
  })

  it("prefers the most specific link over its parent", () => {
    expect(isActivePath("/tasks/mine", "/tasks", hrefs)).toBe(false)
  })

  it("keeps a parent active for nested detail pages without their own link", () => {
    expect(isActivePath("/tasks/123", "/tasks", hrefs)).toBe(true)
  })

  it("does not match prefix look-alikes", () => {
    expect(isActivePath("/tasksx", "/tasks", hrefs)).toBe(false)
  })
})

describe("placeholderSlugs", () => {
  it("lists tenant placeholder paths without the dedicated dashboard page", () => {
    const slugs = placeholderSlugs(tenantNavigation, "/", ["/dashboard"]).map((p) => p.slug.join("/"))
    expect(slugs).toContain("finance/daily-closing")
    expect(slugs).not.toContain("dashboard")
    // Phase 2 screens are built, so they are real pages rather than placeholders.
    expect(slugs).not.toContain("businesses/new")
    expect(slugs).not.toContain("employees")
    expect(slugs).not.toContain("settings/security")
    expect(slugs.some((s) => s.startsWith("admin"))).toBe(false)
  })

  it("lists admin paths relative to /admin", () => {
    const slugs = placeholderSlugs(adminNavigation, "/admin", ["/admin"]).map((p) => p.slug.join("/"))
    expect(slugs).toContain("plans")
    expect(slugs).toContain("businesses/details")
    expect(slugs).not.toContain("")
  })
})

describe("filterNavigation", () => {
  const titles = (groups: ReturnType<typeof filterNavigation>) =>
    groups.flatMap((g) => g.sections.flatMap((s) => [s.title, ...(s.items ?? []).map((i) => `${s.title}/${i.title}`)]))

  it("shows everything to an owner", () => {
    const all = titles(filterNavigation(tenantNavigation, { roleKey: "owner", permissions: [] }))
    expect(all).toContain("Employees/Roles and Permissions")
    expect(all).toContain("Auditing/Audit Logs")
  })

  it("hides sections an employee cannot use and keeps personal ones", () => {
    const visible = titles(filterNavigation(tenantNavigation, { roleKey: "employee", permissions: ["finance.create"] }))
    expect(visible).toContain("Task Management/My Tasks")
    expect(visible).toContain("Daily Finance/Expenses")
    expect(visible).toContain("Settings/Security")
    expect(visible).not.toContain("Task Management/Team Tasks")
    expect(visible).not.toContain("Daily Finance/Transactions")
    expect(visible.some((t) => t.startsWith("Auditing"))).toBe(false)
    expect(visible.some((t) => t.startsWith("Employees"))).toBe(false)
    expect(visible).not.toContain("Settings/Business Profile")
  })

  it("gives an auditor audit views but not role management", () => {
    const visible = titles(
      filterNavigation(tenantNavigation, {
        roleKey: "auditor",
        permissions: ["members.view", "finance.view", "inventory.view", "audit.view", "audit.manage", "reports.view"],
      }),
    )
    expect(visible).toContain("Auditing/Audit Logs")
    expect(visible).toContain("Employees/Employee List")
    expect(visible).not.toContain("Employees/Roles and Permissions")
  })

  it("shows only permission-free entries when there is no active business", () => {
    const visible = titles(filterNavigation(tenantNavigation, null))
    expect(visible).toContain("Dashboard")
    expect(visible.some((t) => t.startsWith("Auditing"))).toBe(false)
  })
})
