// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor, manager: Actor, storekeeper: Actor, auditor: Actor, outsider: Actor
let biz: string
let main: string, branch: string, bolts: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  storekeeper = await createUser(db, "store")
  auditor = await createUser(db, "auditor")
  outsider = await createUser(db, "outsider")
  biz = await createBusiness(db, owner, "Stock Co")
  await createBusiness(db, outsider, "Other Co")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, storekeeper, "employee")
  await addMember(db, owner, biz, auditor, "auditor")
  await as(db, owner, async (tx) => {
    main = (
      await rows<{ id: string }>(
        tx,
        "insert into public.warehouses (business_id, name) values ($1, 'Main') returning id",
        [biz],
      )
    )[0]!.id
    branch = (
      await rows<{ id: string }>(
        tx,
        "insert into public.warehouses (business_id, name) values ($1, 'Branch') returning id",
        [biz],
      )
    )[0]!.id
    bolts = (
      await rows<{ id: string }>(
        tx,
        "insert into public.products (business_id, sku, name, unit, minimum_stock) values ($1, 'BLT-10', 'Bolt M10', 'pcs', 20) returning id",
        [biz],
      )
    )[0]!.id
    await tx.query("select public.set_opening_stock($1, $2, '100')", [bolts, main])
  })
}, 60_000)

const qty = async (warehouse: string) =>
  (
    await db.query<{ q: string }>(
      "select coalesce((select quantity::text from public.stock_balances where product_id = $1 and warehouse_id = $2), '0') as q",
      [bolts, warehouse],
    )
  ).rows[0]!.q
const move = (actor: Actor, kind: string, amount: string, to?: string) =>
  as(db, actor, (tx) =>
    tx.query("select public.record_stock_movement($1, $2, $3, $4, $5, $6)", [
      biz,
      kind,
      bolts,
      main,
      amount,
      to ?? null,
    ]),
  )

describe("inventory", () => {
  it("opening stock is a movement and can only be set once", async () => {
    expect(await qty(main)).toBe("100.000")
    await expect(
      as(db, owner, (tx) => tx.query("select public.set_opening_stock($1, $2, '5')", [bolts, main])),
    ).rejects.toThrow(/before any other movement/)
  })

  it("receive and issue update balances through movements; stock never goes negative", async () => {
    await move(storekeeper, "receive", "25.5")
    await move(storekeeper, "issue", "10")
    expect(await qty(main)).toBe("115.500")
    await expect(move(storekeeper, "issue", "1000")).rejects.toThrow(/Not enough stock/)
    const sum = await db.query<{ s: string }>(
      "select sum(quantity)::text as s from public.stock_movements where product_id = $1 and warehouse_id = $2",
      [bolts, main],
    )
    expect(sum.rows[0]!.s).toBe("115.500")
  })

  it("transfers move stock between warehouses as a pair of movements", async () => {
    await move(storekeeper, "transfer", "15.5", branch)
    expect([await qty(main), await qty(branch)]).toEqual(["100.000", "15.500"])
  })

  it("balances cannot be written directly; movements are append-only", async () => {
    await expect(
      as(db, owner, (tx) =>
        tx.query("update public.stock_balances set quantity = 9999 where product_id = $1", [bolts]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(db.query("delete from public.stock_movements")).rejects.toThrow(/append-only/)
  })

  it("adjustments wait for a manager's approval before they post", async () => {
    const adj = await as(
      db,
      storekeeper,
      async (tx) =>
        (
          await rows<{ id: string }>(
            tx,
            "select public.request_stock_adjustment($1, $2, $3, '-3', 'Damaged in rain') as id",
            [biz, bolts, main],
          )
        )[0]!.id,
    )
    expect(await qty(main)).toBe("100.000")
    const req = (
      await db.query<{ id: string }>("select approval_request_id as id from public.stock_adjustments where id = $1", [
        adj,
      ])
    ).rows[0]!.id
    expect(
      await as(
        db,
        storekeeper,
        async (tx) =>
          (await rows<{ r: { ok: boolean } }>(tx, "select public.act_on_approval($1, 'approve') as r", [req]))[0]!.r,
      ),
    ).toMatchObject({ ok: false })
    await as(db, manager, (tx) => tx.query("select public.act_on_approval($1, 'approve')", [req]))
    expect(await qty(main)).toBe("97.000")
  })

  it("stock counts turn discrepancies into adjustments that need approval", async () => {
    const audit = await as(
      db,
      auditor,
      async (tx) => (await rows<{ id: string }>(tx, "select public.start_stock_audit($1) as id", [main]))[0]!.id,
    )
    const item = (
      await db.query<{ id: string; system_quantity: string }>(
        "select id, system_quantity::text from public.stock_audit_items where audit_id = $1 and product_id = $2",
        [audit, bolts],
      )
    ).rows[0]!
    expect(item.system_quantity).toBe("97.000")
    await as(db, storekeeper, (tx) => tx.query("select public.record_stock_count($1, '95', null)", [item.id]))
    await expect(as(db, auditor, (tx) => tx.query("select public.submit_stock_audit($1)", [audit]))).rejects.toThrow(
      /needs a reason/,
    )
    await as(db, storekeeper, (tx) =>
      tx.query("select public.record_stock_count($1, '95', 'Two missing from bin 4')", [item.id]),
    )
    const created = await as(
      db,
      auditor,
      async (tx) => (await rows<{ n: number }>(tx, "select public.submit_stock_audit($1) as n", [audit]))[0]!.n,
    )
    expect(created).toBe(1)
    expect(await qty(main)).toBe("97.000") // not posted until approved
    await expect(
      as(db, storekeeper, (tx) => tx.query("select public.verify_stock_count($1, 'verified')", [item.id])),
    ).rejects.toThrow(/permission/)
    await as(db, auditor, (tx) => tx.query("select public.verify_stock_count($1, 'verified')", [item.id]))
  })

  it("flags low stock and notifies inventory managers once per day", async () => {
    await move(storekeeper, "issue", "95") // 2 left in Main + 15.5 in Branch = 17.5 < 20
    const low = await as(db, manager, (tx) =>
      rows<{ name: string; on_hand: string }>(tx, "select name, on_hand from public.low_stock_products($1)", [biz]),
    )
    expect(low[0]).toMatchObject({ name: "Bolt M10" })
    await move(storekeeper, "issue", "1")
    const notes = await db.query("select user_id from public.notifications where type = 'inventory.low_stock'")
    expect(notes.rows.length).toBe(1) // only the owner holds inventory.manage by default; deduped
  })

  it("employees without inventory rights and outsiders are refused", async () => {
    await expect(
      as(db, outsider, (tx) =>
        tx.query("select public.record_stock_movement($1, 'receive', $2, $3, '1')", [biz, bolts, main]),
      ),
    ).rejects.toThrow(/permission/)
    const seen = await as(db, outsider, (tx) => rows(tx, "select 1 from public.products where business_id = $1", [biz]))
    expect(seen).toHaveLength(0)
    await expect(
      as(db, storekeeper, (tx) =>
        tx.query("insert into public.products (business_id, sku, name) values ($1, 'X-1', 'Sneaky')", [biz]),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})
