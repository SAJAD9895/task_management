// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { addMember, as, createBusiness, createTestDatabase, createUser, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor, manager: Actor, clerk: Actor, auditor: Actor, outsider: Actor
let biz: string, other: string
let cash: string, bank: string
let catExpense: string, catIncome: string

let key = 0
const k = () => `test-key-${Date.now()}-${++key}`

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  manager = await createUser(db, "manager")
  clerk = await createUser(db, "clerk")
  auditor = await createUser(db, "auditor")
  outsider = await createUser(db, "outsider")
  biz = await createBusiness(db, owner, "Finance Co")
  other = await createBusiness(db, outsider, "Other Co")
  await addMember(db, owner, biz, manager, "manager")
  await addMember(db, owner, biz, clerk, "employee")
  await addMember(db, owner, biz, auditor, "auditor")
  cash = await as(
    db,
    owner,
    async (tx) =>
      (
        await rows<{ id: string }>(tx, "select public.create_financial_account($1, 'Till', 'cash', '1000.00') as id", [
          biz,
        ])
      )[0]!.id,
  )
  bank = await as(
    db,
    owner,
    async (tx) =>
      (
        await rows<{ id: string }>(
          tx,
          "select public.create_financial_account($1, 'HDFC Current', 'bank', '0') as id",
          [biz],
        )
      )[0]!.id,
  )
  catExpense = (
    await db.query<{ id: string }>(
      "select id from public.financial_categories where business_id = $1 and name = 'Supplies'",
      [biz],
    )
  ).rows[0]!.id
  catIncome = (
    await db.query<{ id: string }>(
      "select id from public.financial_categories where business_id = $1 and name = 'Sales'",
      [biz],
    )
  ).rows[0]!.id
}, 60_000)

const balance = async (account: string) =>
  (
    await db.query<{ b: string }>("select current_balance::text as b from public.financial_accounts where id = $1", [
      account,
    ])
  ).rows[0]!.b
const ledgerSum = async (account: string) =>
  (
    await db.query<{ s: string }>(
      "select coalesce(sum(amount), 0)::text as s from public.ledger_entries where account_id = $1",
      [account],
    )
  ).rows[0]!.s
async function record(
  actor: Actor,
  type: "income" | "expense",
  amount: string,
  opts: { account?: string; key?: string; date?: string } = {},
) {
  return as(
    db,
    actor,
    async (tx) =>
      (
        await rows<{ transaction_id: string; status: string }>(
          tx,
          "select * from public.record_transaction($1, $2::public.fin_txn_type, $3, $4, $5, $6::date, $7, 'test', null, null, true)",
          [
            biz,
            type,
            opts.account ?? cash,
            type === "income" ? catIncome : catExpense,
            amount,
            opts.date ?? new Date().toISOString().slice(0, 10),
            opts.key ?? k(),
          ],
        )
      )[0]!,
  )
}
const approve = async (actor: Actor, txnId: string) => {
  const req = (
    await db.query<{ id: string }>(
      "select approval_request_id as id from public.financial_transactions where id = $1",
      [txnId],
    )
  ).rows[0]!.id
  return as(
    db,
    actor,
    async (tx) =>
      (await rows<{ r: { ok: boolean } }>(tx, "select public.act_on_approval($1, 'approve') as r", [req]))[0]!.r,
  )
}

describe("finance", () => {
  it("opening balance is posted through the ledger", async () => {
    expect(await balance(cash)).toBe("1000.00")
    expect(await ledgerSum(cash)).toBe("1000.00")
  })

  it("income without an approval rule posts immediately", async () => {
    const r = await record(clerk, "income", "250.50")
    expect(r.status).toBe("posted")
    expect(await balance(cash)).toBe("1250.50")
  })

  it("expenses wait for approval, then post exactly once", async () => {
    const r = await record(clerk, "expense", "200.00")
    expect(r.status).toBe("pending_approval")
    expect(await balance(cash)).toBe("1250.50")
    expect(await approve(manager, r.transaction_id)).toMatchObject({ ok: true })
    expect(await balance(cash)).toBe("1050.50")
    expect(await ledgerSum(cash)).toBe("1050.50")
  })

  it("the same idempotency key never creates a second transaction", async () => {
    const key1 = k()
    const a = await record(clerk, "income", "10.00", { key: key1 })
    const b = await record(clerk, "income", "10.00", { key: key1 })
    expect(b.transaction_id).toBe(a.transaction_id)
    expect(await balance(cash)).toBe("1060.50")
  })

  it("keeps cents exact (no floating point drift)", async () => {
    for (let i = 0; i < 10; i++) await record(clerk, "income", "0.10")
    expect(await balance(cash)).toBe("1061.50")
  })

  it("rejects bad amounts", async () => {
    await expect(record(clerk, "income", "12.345")).rejects.toThrow(/2 decimal/)
    await expect(record(clerk, "income", "0")).rejects.toThrow(/greater than zero/)
    await expect(record(clerk, "income", "1e3")).rejects.toThrow(/decimal/)
  })

  it("large expenses need manager then owner, and cash can never go negative", async () => {
    const r = await record(clerk, "expense", "6000.00")
    await approve(manager, r.transaction_id)
    await expect(approve(owner, r.transaction_id)).rejects.toThrow(/Not enough cash/)
    expect(await balance(cash)).toBe("1061.50")
  })

  it("posted transactions are frozen; corrections are reversals", async () => {
    const r = await record(clerk, "income", "100.00")
    await expect(
      as(db, clerk, (tx) =>
        tx.query("update public.financial_transactions set amount = 1 where id = $1", [r.transaction_id]),
      ),
    ).rejects.toThrow(/no longer be edited/)
    await expect(
      db.query("delete from public.financial_transactions where id = $1", [r.transaction_id]),
    ).rejects.toThrow(/cannot be deleted/)
    await expect(
      as(db, clerk, (tx) =>
        tx.query("select public.reverse_transaction($1, 'Typed the wrong amount')", [r.transaction_id]),
      ),
    ).rejects.toThrow(/permission/)
    await as(db, owner, (tx) =>
      tx.query("select public.reverse_transaction($1, 'Typed the wrong amount')", [r.transaction_id]),
    )
    expect(await balance(cash)).toBe("1061.50")
    await expect(
      as(db, owner, (tx) => tx.query("select public.reverse_transaction($1, 'Again please')", [r.transaction_id])),
    ).rejects.toThrow(/Only posted/)
    expect(await ledgerSum(cash)).toBe(await balance(cash))
  })

  it("transfers move money between accounts without touching income or expenses", async () => {
    await as(db, owner, (tx) =>
      tx.query("select * from public.create_transfer($1, $2, $3, '500.00', current_date, $4)", [biz, cash, bank, k()]),
    )
    expect(await balance(cash)).toBe("561.50")
    expect(await balance(bank)).toBe("500.00")
    const kinds = await db.query<{ kind: string }>(
      "select distinct kind from public.ledger_entries where transfer_id is not null",
    )
    expect(kinds.rows.map((r) => r.kind).sort()).toEqual(["transfer_in", "transfer_out"])
  })

  it("daily closing computes expected = opening + income − expenses (+ transfers) and records the difference", async () => {
    const today = new Date().toISOString().slice(0, 10)
    const preview = await as(
      db,
      manager,
      async (tx) =>
        (
          await rows<Record<string, string>>(tx, "select * from public.preview_daily_closing($1, $2::date)", [
            cash,
            today,
          ])
        )[0]!,
    )
    expect(
      Number(preview.opening_balance) +
        Number(preview.total_income) -
        Number(preview.total_expenses) +
        Number(preview.transfers_net),
    ).toBeCloseTo(Number(preview.expected_balance), 2)
    expect(preview.expected_balance).toBe(await balance(cash))
    const id = await as(
      db,
      clerk,
      async (tx) =>
        (
          await rows<{ id: string }>(tx, "select public.close_day($1, $2::date, '560.00', 'short by 1.50') as id", [
            cash,
            today,
          ])
        )[0]!.id,
    )
    const c = (
      await db.query<{ difference: string; status: string }>(
        "select difference::text, status from public.daily_closings where id = $1",
        [id],
      )
    ).rows[0]!
    expect(c).toEqual({ difference: "-1.50", status: "pending_approval" })
    await expect(
      as(db, clerk, (tx) => tx.query("select public.close_day($1, $2::date, '560.00')", [cash, today])),
    ).rejects.toThrow(/already been closed/)
    const req = (
      await db.query<{ id: string }>("select approval_request_id as id from public.daily_closings where id = $1", [id])
    ).rows[0]!.id
    await as(db, manager, (tx) => tx.query("select public.act_on_approval($1, 'approve')", [req]))
    // The closed day no longer accepts postings.
    await expect(record(clerk, "income", "5.00", { date: today })).rejects.toThrow(/already closed/)
  })

  it("only the creator sees their own records without finance.view; outsiders see nothing", async () => {
    const own = await as(db, clerk, (tx) =>
      rows<{ created_by: string }>(tx, "select created_by from public.financial_transactions"),
    )
    expect(own.length).toBeGreaterThan(0)
    expect(own.every((r) => r.created_by === clerk.id)).toBe(true)
    const auditorSees = await as(db, auditor, (tx) => rows(tx, "select 1 from public.ledger_entries"))
    expect(auditorSees.length).toBeGreaterThan(0)
    const outsiderSees = await as(db, outsider, (tx) =>
      rows(tx, "select 1 from public.financial_transactions where business_id = $1", [biz]),
    )
    expect(outsiderSees).toHaveLength(0)
    await expect(
      as(db, outsider, (tx) =>
        tx.query("select * from public.record_transaction($1, 'income', $2, $3, '1.00', current_date, $4)", [
          biz,
          cash,
          catIncome,
          k(),
        ]),
      ),
    ).rejects.toThrow(/permission/)
    expect(other).toBeTruthy()
  })

  it("balances cannot be edited directly and the ledger is append-only", async () => {
    await expect(
      as(db, owner, (tx) =>
        tx.query("update public.financial_accounts set current_balance = 999999 where id = $1", [cash]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(db.query("delete from public.ledger_entries")).rejects.toThrow(/append-only/)
  })

  it("an auditor verifies receipts but never their own records", async () => {
    const r = await record(clerk, "income", "1.00", { account: bank })
    await as(db, auditor, (tx) => tx.query("select public.verify_receipt($1)", [r.transaction_id]))
    await expect(
      as(db, clerk, (tx) => tx.query("select public.verify_receipt($1)", [r.transaction_id])),
    ).rejects.toThrow(/permission/)
  })

  it("a draft cannot be switched to a category of the wrong type", async () => {
    const r = await as(
      db,
      clerk,
      async (tx) =>
        (
          await rows<{ transaction_id: string }>(
            tx,
            "select * from public.record_transaction($1, 'expense', $2, $3, '5.00', current_date - 1, $4, null, null, null, false)",
            [biz, bank, catExpense, k()],
          )
        )[0]!,
    )
    await expect(
      as(db, clerk, (tx) =>
        tx.query("update public.financial_transactions set category_id = $1 where id = $2", [
          catIncome,
          r.transaction_id,
        ]),
      ),
    ).rejects.toThrow(/does not match/)
  })

  it("concurrent postings keep the balance equal to the ledger", async () => {
    const before = Number(await balance(bank))
    await Promise.all(Array.from({ length: 8 }, () => record(clerk, "income", "12.34", { account: bank })))
    expect(Number(await balance(bank))).toBeCloseTo(before + 8 * 12.34, 2)
    expect(await ledgerSum(bank)).toBe(await balance(bank))
  })
})
