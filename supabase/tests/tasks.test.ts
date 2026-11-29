// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor, manager: Actor, alice: Actor, bob: Actor, outsider: Actor
let biz: string, otherBiz: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  alice = await createUser(db, "alice")
  bob = await createUser(db, "bob")
  outsider = await createUser(db, "outsider")
  biz = await createBusiness(db, owner, "Tasks Co")
  otherBiz = await createBusiness(db, outsider, "Other Co")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, alice, "employee")
  await addMember(db, owner, biz, bob, "employee")
}, 60_000)

async function createTask(
  by: Actor,
  opts: {
    assignees?: string[]
    checklist?: string[]
    recurrence?: string
    due?: string
    dependsOn?: string[]
    verify?: boolean
  } = {},
) {
  return as(db, by, async (tx) => {
    const r = await rows<{ id: string }>(
      tx,
      `select public.create_task($1, 'Count the stock', null, 'high', null, null, null, $2::date, $3::uuid[], $4::text[], $5::public.task_recurrence, $6, $7::uuid[]) as id`,
      [
        biz,
        opts.due ?? null,
        opts.assignees ?? [],
        opts.checklist ?? [],
        opts.recurrence ?? "none",
        opts.verify ?? true,
        opts.dependsOn ?? [],
      ],
    )
    return r[0]!.id
  })
}
const move = (actor: Actor, id: string, to: string, note?: string) =>
  as(
    db,
    actor,
    async (tx) =>
      (
        await rows<{ s: string }>(tx, "select public.transition_task($1, $2::public.task_status, $3) as s", [
          id,
          to,
          note ?? null,
        ])
      )[0]!.s,
  )

describe("tasks", () => {
  it("only tasks.manage can create tasks; assignees must be members", async () => {
    await expect(createTask(alice)).rejects.toThrow(/permission/)
    await expect(createTask(manager, { assignees: [outsider.id] })).rejects.toThrow(/active members/)
  })

  it("employees see only tasks assigned to them; managers see all", async () => {
    const id = await createTask(manager, { assignees: [alice.id] })
    const seenByBob = await as(db, bob, (tx) => rows(tx, "select 1 from public.tasks where id = $1", [id]))
    const seenByAlice = await as(db, alice, (tx) => rows(tx, "select 1 from public.tasks where id = $1", [id]))
    const seenByOutsider = await as(db, outsider, (tx) => rows(tx, "select 1 from public.tasks where id = $1", [id]))
    expect([seenByAlice.length, seenByBob.length, seenByOutsider.length]).toEqual([1, 0, 0])
  })

  it("runs the review workflow with separation of duties", async () => {
    const id = await createTask(manager, { assignees: [alice.id], checklist: ["Shelf A", "Shelf B"] })
    await expect(move(bob, id, "in_progress")).rejects.toThrow(/not found/) // cannot even see it
    expect(await move(alice, id, "in_progress")).toBe("in_progress")
    await expect(move(alice, id, "completed")).rejects.toThrow(/checklist/)
    const items = await as(db, alice, (tx) =>
      rows<{ id: string }>(tx, "select id from public.task_checklists where task_id = $1", [id]),
    )
    for (const it of items)
      await as(db, alice, (tx) => tx.query("select public.toggle_checklist_item($1, true)", [it.id]))
    expect(await move(alice, id, "completed")).toBe("in_review") // needs verification
    await expect(move(alice, id, "completed")).rejects.toThrow(/manager can verify/)
    await expect(move(manager, id, "rejected")).rejects.toThrow(/Explain/)
    expect(await move(manager, id, "rejected", "Recount shelf B")).toBe("rejected")
    expect(await move(alice, id, "in_progress")).toBe("in_progress")
    expect(await move(alice, id, "in_review")).toBe("in_review")
    expect(await move(manager, id, "completed")).toBe("completed")
    const act = await as(db, alice, (tx) =>
      rows<{ action: string }>(tx, "select action from public.task_activity where task_id = $1", [id]),
    )
    expect(act.filter((a) => a.action === "status_changed").length).toBe(6)
  })

  it("a manager assigned to a task cannot verify their own work", async () => {
    const id = await createTask(owner, { assignees: [manager.id] })
    await move(manager, id, "in_progress")
    await move(manager, id, "in_review")
    await expect(move(manager, id, "completed")).rejects.toThrow(/assigned to you/)
  })

  it("blocks starting a task until its dependencies are completed", async () => {
    const first = await createTask(manager, { assignees: [alice.id], verify: false })
    const second = await createTask(manager, { assignees: [alice.id], dependsOn: [first] })
    await expect(move(alice, second, "in_progress")).rejects.toThrow(/waiting on other tasks/)
    await move(alice, first, "in_progress")
    expect(await move(alice, first, "completed")).toBe("completed")
    expect(await move(alice, second, "in_progress")).toBe("in_progress")
  })

  it("completing a recurring task schedules the next occurrence", async () => {
    const id = await createTask(manager, {
      assignees: [alice.id],
      recurrence: "weekly",
      due: "2026-12-01",
      verify: false,
      checklist: ["Open"],
    })
    await move(alice, id, "in_progress")
    const item = await as(db, alice, (tx) =>
      rows<{ id: string }>(tx, "select id from public.task_checklists where task_id = $1", [id]),
    )
    await as(db, alice, (tx) => tx.query("select public.toggle_checklist_item($1, true)", [item[0]!.id]))
    await move(alice, id, "completed")
    const next = await as(db, alice, (tx) =>
      rows<{ due_date: string; status: string }>(
        tx,
        "select due_date::text, status from public.tasks where recurrence_source_id = $1",
        [id],
      ),
    )
    expect(next).toEqual([{ due_date: "2026-12-08", status: "assigned" }])
  })

  it("closed tasks are frozen and status cannot be set directly", async () => {
    const id = await createTask(manager, { assignees: [alice.id] })
    await expect(
      as(db, manager, (tx) => tx.query("update public.tasks set status = 'completed' where id = $1", [id])),
    ).rejects.toThrow(/permission denied/)
    await move(manager, id, "cancelled")
    await expect(
      as(db, manager, (tx) => tx.query("update public.tasks set title = 'Changed' where id = $1", [id])),
    ).rejects.toThrow(/cannot be edited/)
  })

  it("notifies assignees and creates one overdue notice per day", async () => {
    const id = await createTask(manager, { assignees: [bob.id], due: "2020-01-01" })
    const assigned = await as(db, bob, (tx) =>
      rows(tx, "select 1 from public.notifications where link = $1 and type = 'task.assigned'", [`/tasks/${id}`]),
    )
    expect(assigned).toHaveLength(1)
    await as(db, bob, (tx) => tx.query("select public.refresh_overdue_notifications($1)", [biz]))
    await as(db, bob, (tx) => tx.query("select public.refresh_overdue_notifications($1)", [biz]))
    const overdue = await as(db, bob, (tx) =>
      rows(tx, "select 1 from public.notifications where link = $1 and type = 'task.overdue'", [`/tasks/${id}`]),
    )
    expect(overdue).toHaveLength(1)
  })

  it("comments are limited to people who can see the task", async () => {
    const id = await createTask(manager, { assignees: [alice.id] })
    await as(db, alice, (tx) => tx.query("select public.add_task_comment($1, 'On it')", [id]))
    await expect(as(db, bob, (tx) => tx.query("select public.add_task_comment($1, 'Sneaky')", [id]))).rejects.toThrow(
      /not found/,
    )
  })

  it("tasks of another business are invisible and untouchable", async () => {
    const id = await createTask(manager, { assignees: [alice.id] })
    const seen = await as(db, outsider, (tx) => rows(tx, "select 1 from public.task_comments where task_id = $1", [id]))
    expect(seen).toHaveLength(0)
    await expect(move(outsider, id, "cancelled")).rejects.toThrow(/not found/)
    expect(otherBiz).toBeTruthy()
  })

  it("attachment paths must live under the business and task", async () => {
    const id = await createTask(manager, { assignees: [alice.id] })
    await as(db, alice, (tx) =>
      tx.query(
        "insert into public.task_attachments (business_id, task_id, storage_path, file_name, size_bytes) values ($1, $2, $3, 'a.pdf', 10)",
        [biz, id, `${biz}/tasks/${id}/x-a.pdf`],
      ),
    )
    await expect(
      as(db, alice, (tx) =>
        tx.query(
          "insert into public.task_attachments (business_id, task_id, storage_path, file_name, size_bytes) values ($1, $2, $3, 'b.pdf', 10)",
          [biz, id, `${otherBiz}/tasks/${id}/b.pdf`],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})
