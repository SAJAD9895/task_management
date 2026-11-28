import { describe, expect, it } from "vitest"

import {
  adminNavigation,
  auxiliaryRoutes,
  findRoute,
  flattenNavigation,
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
    expect(slugs).toContain("businesses/new")
    expect(slugs).not.toContain("dashboard")
    expect(slugs.some((s) => s.startsWith("admin"))).toBe(false)
  })

  it("lists admin paths relative to /admin", () => {
    const slugs = placeholderSlugs(adminNavigation, "/admin", ["/admin"]).map((p) => p.slug.join("/"))
    expect(slugs).toContain("plans")
    expect(slugs).toContain("businesses/details")
    expect(slugs).not.toContain("")
  })
})
