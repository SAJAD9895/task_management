// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor, manager: Actor, clerk: Actor, auditor: Actor, admin: Actor, outsider: Actor
let biz: string, cash: string, supplies: string, vendor: string

let n = 0
const key = () => `k-${Date.now()}-${++n}`

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  clerk = await createUser(db, "clerk")
  auditor = await createUser(db, "auditor")
  admin = await createUser(db, "admin")
  outsider = await createUser(db, "outsider")
  biz = await createBusiness(db, owner, "Audit Co")
  await createBusiness(db, outsider, "Other Co")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, clerk, "employee")
  await addMember(db, owner, biz, auditor, "auditor")
  await db.query("insert into public.platform_admins (user_id) values ($1)", [admin.id])
  // Operating hours wide open so the outside-hours rule does not interfere with other assertions.
  await db.query(
    "insert into public.business_settings (business_id, setting_key, setting_value) values ($1, 'fraud_rules', $2)",
    [biz, JSON.stringify({ hours_start: "00:00", hours_end: "23:59:59" })],
  )
  cash = await as(
    db,
    owner,
    async (tx) =>
      (
        await rows<{ id: string }>(tx, "select public.create_financial_account($1, 'Till', 'cash', '100000') as id", [
          biz,
        ])
      )[0]!.id,
  )
  supplies = (
    await db.query<{ id: string }>(
      "select id from public.financial_categories where business_id = $1 and name = 'Supplies'",
      [biz],
    )
  ).rows[0]!.id
  vendor = await as(
    db,
    owner,
    async (tx) =>
      (
        await rows<{ id: string }>(
          tx,
          "insert into public.vendors (business_id, name) values ($1, 'Acme Paper') returning id",
          [biz],
        )
      )[0]!.id,
  )
}, 60_000)

const expense = (actor: Actor, amount: string) =>
  as(db, actor, (tx) =>
    tx.query(
      "select * from public.record_transaction($1, 'expense', $2, $3, $4, current_date, $5, 'paper', $6, null, true)",
      [biz, cash, supplies, amount, key(), vendor],
    ),
  )
const alerts = async (rule: string) =>
  (await db.query("select * from public.fraud_alerts where business_id = $1 and rule_key = $2", [biz, rule])).rows

describe("unusual-activity rules", () => {
  it("flags a possible duplicate expense once", async () => {
    await expense(clerk, "1234.00")
    await expense(clerk, "1234.00")
    await expense(clerk, "1234.00")
    expect((await alerts("duplicate_expense")).length).toBeGreaterThanOrEqual(1)
    const a = (await alerts("duplicate_expense"))[0] as { description: string; title: string }
    expect(`${a.title} ${a.description}`).not.toMatch(/fraud/i)
  })

  it("flags repeated expenses just below the two-step approval limit", async () => {
    for (const amt of ["4800.00", "4750.00", "4900.00"]) await expense(clerk, amt)
    expect(await alerts("below_threshold_pattern")).toHaveLength(1)
  })

  it("flags repeated refused approval attempts", async () => {
    for (let i = 0; i < 3; i++) {
      await as(db, manager, async (tx) => {
        const r = await rows<{ transaction_id: string }>(
          tx,
          "select * from public.record_transaction($1, 'expense', $2, $3, '10.00', current_date, $4, 'pens', null, null, true)",
          [biz, cash, supplies, key()],
        )
        const req = await rows<{ id: string }>(
          tx,
          "select approval_request_id as id from public.financial_transactions where id = $1",
          [r[0]!.transaction_id],
        )
        await tx.query("select public.act_on_approval($1, 'approve')", [req[0]!.id]) // own request → refused, recorded
      })
    }
    expect(await alerts("repeated_refused_approvals")).toHaveLength(1)
  })

  it("only auditors see alerts; nobody investigates alerts about themselves; outcomes need notes", async () => {
    const seenByClerk = await as(db, clerk, (tx) => rows(tx, "select 1 from public.fraud_alerts"))
    expect(seenByClerk).toHaveLength(0)
    const alert = (await alerts("duplicate_expense"))[0] as { id: string }
    await expect(
      as(db, auditor, (tx) => tx.query("select public.update_alert_status($1, 'false_positive')", [alert.id])),
    ).rejects.toThrow(/notes/)
    await as(db, auditor, (tx) =>
      tx.query("select public.update_alert_status($1, 'false_positive', 'Two separate paper deliveries')", [alert.id]),
    )
    const events = await as(db, auditor, (tx) =>
      rows(tx, "select 1 from public.fraud_alert_events where alert_id = $1", [alert.id]),
    )
    expect(events).toHaveLength(1)
  })
})

describe("findings and activity", () => {
  it("auditors record findings; the assignee can resolve with an explanation", async () => {
    const id = await as(
      db,
      auditor,
      async (tx) =>
        (
          await rows<{ id: string }>(
            tx,
            "insert into public.audit_findings (business_id, title, description, severity, assigned_to) values ($1, 'Missing bills', 'Three expenses lack bills', 'medium', $2) returning id",
            [biz, clerk.id],
          )
        )[0]!.id,
    )
    await expect(
      as(db, clerk, (tx) => tx.query("select public.update_finding_status($1, 'resolved')", [id])),
    ).rejects.toThrow(/Describe/)
    await as(db, clerk, (tx) => tx.query("select public.update_finding_status($1, 'resolved', 'Bills uploaded')", [id]))
    await expect(
      as(db, clerk, (tx) =>
        tx.query("insert into public.audit_findings (business_id, title, description) values ($1, 'x', 'y')", [biz]),
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it("employee activity is visible to auditors only", async () => {
    await as(db, clerk, (tx) => tx.query("select public.record_login($1, '{}')", [biz]))
    const rowsSeen = await as(db, auditor, (tx) =>
      rows<{ email: string; logins: number; finance_submitted: number }>(
        tx,
        "select * from public.employee_activity($1, current_date - 7, current_date)",
        [biz],
      ),
    )
    const c = rowsSeen.find((r) => r.email === clerk.email)!
    expect(Number(c.logins)).toBe(1)
    expect(Number(c.finance_submitted)).toBeGreaterThan(0)
    await expect(
      as(db, clerk, (tx) =>
        tx.query("select * from public.employee_activity($1, current_date - 7, current_date)", [biz]),
      ),
    ).rejects.toThrow(/permission/)
  })
})

describe("dashboard and reports", () => {
  it("shows each role only the sections it may see", async () => {
    const forOwner = await as(
      db,
      owner,
      async (tx) =>
        (await rows<{ d: Record<string, unknown> }>(tx, "select public.dashboard_summary($1) as d", [biz]))[0]!.d,
    )
    const forClerk = await as(
      db,
      clerk,
      async (tx) =>
        (await rows<{ d: Record<string, unknown> }>(tx, "select public.dashboard_summary($1) as d", [biz]))[0]!.d,
    )
    expect(Object.keys(forOwner).sort()).toEqual(["activity", "approvals", "audit", "finance", "inventory", "tasks"])
    // Employees handle stock by default (inventory.operate) but see no finance or audit data.
    expect(Object.keys(forClerk).sort()).toEqual(["activity", "approvals", "inventory", "tasks"])
    expect((forOwner.finance as { cash_total: string }).cash_total).toMatch(/^\d+\.\d{2}$/)
    await expect(as(db, outsider, (tx) => tx.query("select public.dashboard_summary($1)", [biz]))).rejects.toThrow(
      /not a member/,
    )
  })

  it("reports require reports.view and return exact money", async () => {
    const r = await as(
      db,
      manager,
      async (tx) =>
        (
          await rows<{ r: { total_expenses: string } }>(
            tx,
            "select public.finance_report($1, current_date - 30, current_date) as r",
            [biz],
          )
        )[0]!.r,
    )
    expect(r.total_expenses).toMatch(/^\d+\.\d{2}$/)
    await expect(
      as(db, clerk, (tx) => tx.query("select public.finance_report($1, current_date - 30, current_date)", [biz])),
    ).rejects.toThrow(/permission/)
  })
})

describe("platform", () => {
  it("new businesses start on a trial and plan limits are enforced", async () => {
    const sub = (
      await db.query<{ status: string }>("select status from public.subscriptions where business_id = $1", [biz])
    ).rows[0]!
    expect(sub.status).toBe("trialing")
    const free = (await db.query<{ id: string }>("select id from public.subscription_plans where code = 'free'"))
      .rows[0]!.id
    await as(db, admin, (tx) =>
      tx.query("select public.admin_change_plan($1, $2, 'active', current_date + 30)", [biz, free]),
    )
    const employeeRole = (
      await db.query<{ id: string }>(
        "select id from public.business_roles where business_id = $1 and key = 'employee'",
        [biz],
      )
    ).rows[0]!.id
    await expect(
      as(db, owner, (tx) =>
        tx.query("select public.create_invitation($1, 'extra@example.test', $2)", [biz, employeeRole]),
      ),
    ).rejects.toThrow(/plan allows 3 employees/)
  })

  it("platform functions are for platform admins only — not even business owners", async () => {
    await expect(as(db, owner, (tx) => tx.query("select public.platform_overview()"))).rejects.toThrow(
      /Platform administrators only/,
    )
    const o = await as(
      db,
      admin,
      async (tx) => (await rows<{ o: { businesses: number } }>(tx, "select public.platform_overview() as o"))[0]!.o,
    )
    expect(o.businesses).toBeGreaterThanOrEqual(2)
    const list = await as(db, admin, (tx) => rows(tx, "select * from public.admin_business_list()"))
    expect(list.length).toBeGreaterThanOrEqual(2)
    // Platform admins do not get tenant records.
    const txns = await as(db, admin, (tx) => rows(tx, "select 1 from public.financial_transactions"))
    expect(txns).toHaveLength(0)
  })

  it("suspending a business cuts off its members", async () => {
    const victim = await createUser(db, "victim")
    const b = await createBusiness(db, victim, "Suspended Co")
    await as(db, admin, (tx) => tx.query("select public.admin_set_business_status($1, 'suspended', 'Unpaid')", [b]))
    const seen = await as(db, victim, (tx) => rows(tx, "select 1 from public.businesses where id = $1", [b]))
    expect(seen).toHaveLength(0)
    await as(db, admin, (tx) => tx.query("select public.admin_set_business_status($1, 'active', 'Paid')", [b]))
  })

  it("support tickets are shared between the business and platform staff only", async () => {
    const t = await as(
      db,
      clerk,
      async (tx) =>
        (
          await rows<{ id: string }>(
            tx,
            "select public.create_support_ticket($1, 'Cannot upload bill', 'It fails') as id",
            [biz],
          )
        )[0]!.id,
    )
    await as(db, admin, (tx) => tx.query("select public.reply_support_ticket($1, 'Looking into it')", [t]))
    const msgs = await as(db, clerk, (tx) =>
      rows<{ is_staff: boolean }>(
        tx,
        "select is_staff from public.support_messages where ticket_id = $1 order by created_at",
        [t],
      ),
    )
    expect(msgs.map((m) => m.is_staff)).toEqual([false, true])
    const other = await as(db, outsider, (tx) => rows(tx, "select 1 from public.support_tickets where id = $1", [t]))
    expect(other).toHaveLength(0)
  })
})

describe("storage access", () => {
  it("mirrors record visibility", async () => {
    const t = await as(
      db,
      manager,
      async (tx) =>
        (
          await rows<{ id: string }>(
            tx,
            "select public.create_task($1, 'Doc task', null, 'low', null, null, null, null, $2::uuid[]) as id",
            [biz, [clerk.id]],
          )
        )[0]!.id,
    )
    const path = `${biz}/tasks/${t}/abc-file.pdf`
    const can = (actor: Actor, p: string, write = false) =>
      as(
        db,
        actor,
        async (tx) =>
          (await rows<{ ok: boolean }>(tx, "select private.can_access_attachment($1, $2) as ok", [p, write]))[0]!.ok,
      )
    expect(await can(clerk, path)).toBe(true)
    expect(await can(outsider, path)).toBe(false)
    expect(await can(clerk, `${biz}/tasks/not-a-uuid/x`)).toBe(false)
    expect(await can(clerk, `../${path}`)).toBe(false)
  })
})
