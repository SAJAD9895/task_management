import { expect, test } from "@playwright/test"

/** Signed-out behaviour. Creates no data, safe against any environment. */
test.describe("signed-out access", () => {
  test("app routes redirect to sign-in and remember the destination", async ({ page }) => {
    await page.goto("/employees")
    await expect(page).toHaveURL(/\/login\?next=%2Femployees$/)
    await expect(
      page.getByRole("heading", { name: "Sign in" }).or(page.getByText("Sign in", { exact: true }).first()),
    ).toBeVisible()
  })

  test("home and the Super Admin console also require sign-in", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveURL(/\/login/)
    await page.goto("/admin")
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/)
  })

  test("sign-in rejects wrong credentials without revealing which part was wrong", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Work email").fill("nobody@example.test")
    await page.getByLabel("Password").fill("wrong-password-1")
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password" })).toBeVisible()
  })

  test("registration validates on the client before submitting", async ({ page }) => {
    await page.goto("/register")
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page.getByText("Enter your full name")).toBeVisible()
    await page.getByLabel("Password").fill("short")
    await page.getByLabel("Password").blur()
    await expect(page.getByText("Use at least 8 characters")).toBeVisible()
  })

  test("forgot-password always answers the same way", async ({ page }) => {
    await page.goto("/forgot-password")
    await page.getByLabel("Work email").fill(`unknown.${Date.now()}@example.test`)
    await page.getByRole("button", { name: "Send reset link" }).click()
    await expect(page.getByRole("status")).toContainText("If an account exists")
  })

  test("an invalid invitation link explains itself", async ({ page }) => {
    await page.goto(`/invite/${"0".repeat(64)}`)
    await expect(page.getByText("Invitation not found")).toBeVisible()
  })

  test("auth callback with a bad code fails safely", async ({ page }) => {
    await page.goto("/auth/callback?code=bogus&next=https://evil.example")
    await expect(page).toHaveURL(/\/login\?error=link_invalid$/)
    await expect(page.getByRole("alert").filter({ hasText: "invalid or has expired" })).toBeVisible()
  })
})
