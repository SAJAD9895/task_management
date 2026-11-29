// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor, manager: Actor, manager2: Actor, employee: Actor
let biz: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  manager2 = await createUser(db, "manager2")
  employee = await createUser(db, "employee")
  biz = await createBusiness(db, owner, "Approvals Co")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, manager2, "manager")
  await addMember(db, owner, biz, employee, "employee")
  // Engine tests use task_completion (no posting side-effects) with the same thresholds as expenses.
  await as(db, owner, (tx) =>
    tx.query(
      `insert into public.approval_rules (business_id, name, entity_type, min_amount, max_amount, steps) values
       ($1, 'Small', 'task_completion', 0, 5000, '{manager}'), ($1, 'Large', 'task_completion', 5000, null, '{manager,owner}')`,
      [biz],
    ),
  )
}, 60_000)

/** Start an approval as the engine would for a module (runs as the DB owner). */
async function start(requester: Actor, amount: string, entity = "task_completion") {
  const r = await db.query<{ id: string | null }>(
    "select private.start_approval($1, $2, gen_random_uuid(), 'Test request', $3::numeric, $4) as id",
    [biz, entity, amount, requester.id],
  )
  return r.rows[0]!.id
}
const act = (actor: Actor, id: string, action: string, comment?: string) =>
  as(
    db,
    actor,
    async (tx) =>
      (
        await rows<{ r: { ok: boolean; status?: string; error?: string } }>(
          tx,
          "select public.act_on_approval($1, $2, $3) as r",
          [id, action, comment ?? null],
        )
      )[0]!.r,
  )
const status = async (id: string) =>
  (
    await db.query<{ status: string; current_step: number }>(
      "select status, current_step from public.approval_requests where id = $1",
      [id],
    )
  ).rows[0]!

describe("approval engine", () => {
  it("seeds default rules for every new business", async () => {
    const r = await as(db, owner, (tx) =>
      rows<{ entity_type: string }>(
        tx,
        "select entity_type from public.approval_rules where business_id = $1 and entity_type <> 'task_completion' order by 1",
        [biz],
      ),
    )
    expect(r.map((x) => x.entity_type)).toEqual(["daily_closing", "expense", "expense", "stock_adjustment"])
  })

  it("returns null when no rule applies (no approval needed)", async () => {
    expect(await start(employee, "100", "income")).toBeNull()
  })

  it("routes small expenses to one manager step", async () => {
    const id = (await start(employee, "4999.99"))!
    const steps = await db.query<{ approver_role: string }>(
      "select approver_role from public.approval_steps where approval_id = $1 order by step_number",
      [id],
    )
    expect(steps.rows.map((s) => s.approver_role)).toEqual(["manager"])
    expect(await act(manager, id, "approve")).toMatchObject({ ok: true, status: "approved" })
  })

  it("requires manager then owner at the threshold, sequentially", async () => {
    const id = (await start(employee, "5000"))!
    expect(await act(owner, id, "approve")).toMatchObject({ ok: true, status: "pending", step: 2 }) // owner may decide the manager step
    // …but the same owner cannot also approve step 2 (separation of duties)
    expect(await act(owner, id, "approve")).toMatchObject({ ok: false, error: expect.stringMatching(/earlier step/) })
    expect((await status(id)).status).toBe("pending")
  })

  it("never lets a requester approve their own request, and records the attempt", async () => {
    const id = (await start(manager, "100"))!
    expect(await act(manager, id, "approve")).toMatchObject({ ok: false, error: "You cannot approve your own request" })
    const ev = await db.query(
      "select 1 from public.security_events where event_type = 'approval.refused' and entity_id = $1 and user_id = $2",
      [id, manager.id],
    )
    expect(ev.rows).toHaveLength(1)
    expect(await act(manager2, id, "approve")).toMatchObject({ ok: true, status: "approved" })
  })

  it("refuses roles that do not match the step and users without approvals.act", async () => {
    const id = (await start(employee, "9000"))!
    expect(await act(employee, id, "approve")).toMatchObject({ ok: false })
    await act(manager, id, "approve")
    expect(await act(manager2, id, "approve")).toMatchObject({ ok: false, error: expect.stringMatching(/Owner/) })
    expect(await act(owner, id, "approve")).toMatchObject({ ok: true, status: "approved" })
  })

  it("rejection and change requests need a comment and end the request", async () => {
    const id = (await start(employee, "50"))!
    await expect(act(manager, id, "reject")).rejects.toThrow(/comment/)
    expect(await act(manager, id, "request_changes", "Attach the bill")).toMatchObject({
      ok: true,
      status: "changes_requested",
    })
    await expect(act(manager2, id, "approve")).rejects.toThrow(/already been decided/)
  })

  it("lets the requester withdraw a pending request", async () => {
    const id = (await start(employee, "75"))!
    await as(db, employee, (tx) => tx.query("select public.cancel_approval($1)", [id]))
    expect((await status(id)).status).toBe("cancelled")
  })

  it("notifies approvers of the current step and the requester of the decision", async () => {
    const id = (await start(employee, "60"))!
    const toManagers = await db.query(
      "select user_id from public.notifications where link = $1 and type = 'approval.pending'",
      [`/approvals/${id}`],
    )
    expect(toManagers.rows).toHaveLength(2)
    await act(manager, id, "approve")
    const toRequester = await as(db, employee, (tx) =>
      rows(tx, "select 1 from public.notifications where link = $1 and type = 'approval.decided'", [
        `/approvals/${id}`,
      ]),
    )
    expect(toRequester).toHaveLength(1)
  })

  it("employees see only their own requests; approvers see all", async () => {
    await start(manager, "10")
    const mine = await as(db, employee, (tx) =>
      rows<{ requested_by: string }>(tx, "select requested_by from public.approval_requests"),
    )
    expect(mine.every((r) => r.requested_by === employee.id)).toBe(true)
    const all = await as(db, manager2, (tx) => rows(tx, "select 1 from public.approval_requests"))
    expect(all.length).toBeGreaterThan(mine.length)
  })

  it("approval history cannot be altered", async () => {
    await expect(db.query("delete from public.approval_actions")).rejects.toThrow(/append-only/)
  })

  it("only approvals.configure can change rules, and steps must name real roles", async () => {
    await expect(
      as(db, manager, (tx) =>
        tx.query(
          "insert into public.approval_rules (business_id, name, entity_type, steps) values ($1, 'x', 'income', '{manager}')",
          [biz],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(
      as(db, owner, (tx) =>
        tx.query(
          "insert into public.approval_rules (business_id, name, entity_type, steps) values ($1, 'x', 'income', '{wizard}')",
          [biz],
        ),
      ),
    ).rejects.toThrow(/roles in this business/)
  })
})
