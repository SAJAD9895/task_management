import { expect, test } from "@playwright/test"

test.describe("application shell", () => {
  test("home redirects to the dashboard", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
    await expect(page.getByText("Not built yet")).toBeVisible()
  })

  test("navigates through the sidebar to a planned module", async ({ page, isMobile }) => {
    await page.goto("/dashboard")
    if (isMobile) await page.locator("[data-sidebar=trigger]").click()

    const nav = page.getByRole("navigation", { name: "Main navigation" })
    await nav.getByRole("button", { name: "Daily Finance" }).click()
    await nav.getByRole("link", { name: "Daily Closing" }).click()

    await expect(page).toHaveURL(/\/finance\/daily-closing$/)
    await expect(page.getByRole("heading", { level: 1, name: "Daily Closing" })).toBeVisible()
    await expect(page.getByText(/delivered in Phase 5/)).toBeVisible()
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Daily Finance")
    if (isMobile) await page.locator("[data-sidebar=trigger]").click()
    await expect(nav.getByRole("link", { name: "Daily Closing" })).toHaveAttribute("aria-current", "page")
  })

  test("unknown paths render the not-found page and are not indexable", async ({ page }) => {
    // With Cache Components the static shell streams first, so the status stays 200 (documented
    // Next.js behaviour); the not-found UI renders and a robots noindex tag is injected.
    await page.goto("/definitely/not/a/page")
    await expect(page.getByText("Page not found")).toBeVisible()
    await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached()
  })

  test("signed-out state is honest: no business, sign-in offered", async ({ page }) => {
    await page.goto("/dashboard")
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible()
  })

  test("Super Admin app has its own shell and navigation", async ({ page, isMobile }) => {
    await page.goto("/admin")
    await expect(page.getByRole("heading", { level: 1, name: "Platform Dashboard" })).toBeVisible()
    if (isMobile) await page.locator("[data-sidebar=trigger]").click()
    const sidebar = page.getByRole("navigation", { name: "Platform navigation" })
    await expect(page.locator("[data-sidebar=sidebar]").getByText("Platform Admin").first()).toBeVisible()
    await expect(sidebar.getByRole("link", { name: "Subscription Plans" })).toBeVisible()
    await expect(sidebar.getByText("Task Management")).toHaveCount(0)
  })
})

test.describe("desktop sidebar", () => {
  test.skip(({ isMobile }) => isMobile, "desktop only")

  test("collapses to an icon rail with flyout menus and remembers the choice", async ({ page }) => {
    await page.goto("/dashboard")
    const shell = page.locator("[data-slot=sidebar]").first()
    await expect(shell).toHaveAttribute("data-state", "expanded")

    await page.locator("[data-sidebar=trigger]").click()
    await expect(shell).toHaveAttribute("data-state", "collapsed")

    // Collapsed: a module opens a flyout listing its pages.
    await page.getByRole("button", { name: "Inventory" }).click()
    await page.getByRole("menuitem", { name: "Warehouses" }).click()
    await expect(page).toHaveURL(/\/inventory\/warehouses$/)

    await page.reload()
    await expect(page.locator("[data-slot=sidebar]").first()).toHaveAttribute("data-state", "collapsed")
  })
})
