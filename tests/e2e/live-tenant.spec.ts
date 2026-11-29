import { createClient } from "@supabase/supabase-js"
import { expect, test, type Page } from "@playwright/test"

/**
 * Full journey against the configured Supabase project. Opt-in (E2E_LIVE=1)
 * because it creates real rows: two throwaway users (deleted afterwards) and one
 * business named "E2E …" (closed afterwards; its audit trail is permanent by design).
 */
const LIVE = process.env.E2E_LIVE === "1"
test.skip(!LIVE, "Set E2E_LIVE=1 to run against the live Supabase project")
test.describe.configure({ mode: "serial" })
test.use({ viewport: { width: 1360, height: 900 } })

const run = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`
const owner = { email: `e2e+owner.${run}@example.test`, password: `Owner-${run}-pw1`, name: "E2E Owner" }
const staff = { email: `e2e+staff.${run}@example.test`, password: `Staff-${run}-pw1`, name: "E2E Staff" }
const businessName = `E2E Traders ${run.slice(-6)}`
let inviteUrl = ""

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  })
}

test.beforeAll(async () => {
  if (!LIVE) return
  const db = admin()
  for (const u of [owner, staff]) {
    const { error } = await db.auth.admin.createUser({
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { full_name: u.name },
    })
    if (error) throw error
  }
})

test.afterAll(async () => {
  if (!LIVE) return
  const db = admin()
  await db
    .from("businesses")
    .update({ status: "closed" })
    .like("name", `E2E Traders ${run.slice(-6)}`)
  const { data } = await db.auth.admin.listUsers({ perPage: 200 })
  for (const u of data?.users ?? []) {
    if (u.email && u.email.includes(run)) await db.auth.admin.deleteUser(u.id)
  }
})

async function signIn(page: Page, user: { email: string; password: string }, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login")
  await page.getByLabel("Work email").fill(user.email)
  await page.getByLabel("Password").fill(user.password)
  await page.getByRole("button", { name: "Sign in" }).click()
  // Wait for the Server Action to finish and the session cookie to be set.
  await page.waitForURL((url) => url.pathname !== "/login")
}

test("owner signs in, is sent to onboarding and creates a business", async ({ page }) => {
  await signIn(page, owner)
  await expect(page).toHaveURL(/\/onboarding$/)
  await page.getByLabel("Business name").fill(businessName)
  await expect(page.getByLabel("Web address")).toHaveValue(/^e2e-traders-/)
  await page.getByRole("button", { name: "Create business" }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, E2E")
  await expect(page.getByRole("button", { name: new RegExp(`Current business: ${businessName}`) })).toContainText(
    "Owner",
  )
  const nav = page.getByRole("navigation", { name: "Main navigation" })
  await expect(nav.getByRole("button", { name: "Employees" })).toBeVisible()
  await expect(nav.getByRole("button", { name: "Auditing" })).toBeVisible()
})

test("owner creates a department and invites an employee", async ({ page }) => {
  await signIn(page, owner)
  await page.goto("/employees/departments")
  await page.getByRole("button", { name: "New department" }).click()
  await page.getByLabel("Name").fill("Warehouse")
  await page.getByRole("button", { name: "Create department" }).click()
  await expect(page.getByRole("table", { name: "Departments" })).toContainText("Warehouse", { timeout: 15_000 })

  await page.goto("/employees")
  await expect(page.getByRole("table", { name: "Employees" })).toContainText("E2E Owner")
  await page.getByRole("button", { name: "Invite employee" }).click()
  await page.getByLabel("Email address").fill(staff.email)
  await page.getByRole("button", { name: "Create invitation" }).click()
  const link = page.getByLabel("Invitation link")
  await expect(link).toHaveValue(/\/invite\/[0-9a-f]{64}$/)
  inviteUrl = await link.inputValue()
  await page.getByRole("button", { name: "Done" }).click()
  await expect(page.getByText(staff.email)).toBeVisible()
})

test("the invited employee accepts and gets a restricted view", async ({ page }) => {
  expect(inviteUrl).not.toBe("")
  const invitePath = new URL(inviteUrl).pathname

  await page.goto(invitePath)
  await expect(page.getByText(`Join ${businessName}`, { exact: true })).toBeVisible()
  await page.getByRole("link", { name: "I already have an account" }).click()
  await page.getByLabel("Work email").fill(staff.email)
  await page.getByLabel("Password").fill(staff.password)
  await page.getByRole("button", { name: "Sign in" }).click()

  await expect(page).toHaveURL(new RegExp(`${invitePath}$`))
  await page.getByRole("button", { name: `Join ${businessName}` }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("button", { name: new RegExp(`Current business: ${businessName}`) })).toContainText(
    "Employee",
  )

  const nav = page.getByRole("navigation", { name: "Main navigation" })
  await expect(nav.getByRole("button", { name: "Task Management" })).toBeVisible()
  await expect(nav.getByRole("button", { name: "Employees" })).toHaveCount(0)
  await expect(nav.getByRole("button", { name: "Auditing" })).toHaveCount(0)

  // Typing the URL directly is refused by the server too.
  await page.goto("/employees/roles")
  await expect(page.getByText("You don't have access to this page")).toBeVisible()

  // The invitation is single-use.
  await page.goto(invitePath)
  await expect(page.getByText("already been used")).toBeVisible()
})

test("owner sees the new employee and an audit trail exists", async ({ page }) => {
  await signIn(page, owner)
  await page.goto("/employees")
  await expect(page.getByRole("table", { name: "Employees" })).toContainText("E2E Staff")

  const db = admin()
  const { data: biz } = await db.from("businesses").select("id").eq("name", businessName).single()
  const { count } = await db.from("audit_logs").select("id", { count: "exact", head: true }).eq("business_id", biz!.id)
  expect(count ?? 0).toBeGreaterThan(5)
})
