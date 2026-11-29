// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { as, createBusiness, createTestDatabase, createUser, roleId, rows, type Actor } from "./helpers/db"

let db: PGlite
let owner: Actor
let biz: string
let employeeRole: string

beforeAll(async () => {
  db = await createTestDatabase()
  owner = await createUser(db, "owner")
  biz = await createBusiness(db, owner, "Delta Retail")
  employeeRole = await roleId(db, biz, "employee")
}, 60_000)

async function invite(email: string) {
  return as(
    db,
    owner,
    async (tx) =>
      (
        await rows<{ token: string; invitation_id: string }>(tx, "select * from public.create_invitation($1, $2, $3)", [
          biz,
          email,
          employeeRole,
        ])
      )[0]!,
  )
}

describe("invitations", () => {
  it("stores only a hash of the token", async () => {
    const { token, invitation_id } = await invite("hash.check@example.test")
    const stored = (
      await db.query<{ token_hash: string }>("select token_hash from public.invitations where id = $1", [invitation_id])
    ).rows[0]!
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(stored.token_hash).not.toBe(token)
  })

  it("can be previewed anonymously with the token, and not without it", async () => {
    const { token } = await invite("preview@example.test")
    const preview = await as(db, null, (tx) =>
      rows<{ business_name: string; role_name: string; status: string }>(
        tx,
        "select * from public.get_invitation($1)",
        [token],
      ),
    )
    expect(preview[0]).toMatchObject({ business_name: "Delta Retail", role_name: "Employee", status: "pending" })
    const wrong = await as(db, null, (tx) => rows(tx, "select * from public.get_invitation($1)", ["0".repeat(64)]))
    expect(wrong).toHaveLength(0)
  })

  it("is accepted only by the invited email address", async () => {
    const invitee = await createUser(db, "invitee")
    const stranger = await createUser(db, "stranger")
    const { token } = await invite(invitee.email.toUpperCase())
    await expect(as(db, stranger, (tx) => tx.query("select public.accept_invitation($1)", [token]))).rejects.toThrow(
      /different email/,
    )
    const joined = await as(
      db,
      invitee,
      async (tx) => (await rows<{ b: string }>(tx, "select public.accept_invitation($1) as b", [token]))[0]!.b,
    )
    expect(joined).toBe(biz)
  })

  it("cannot be reused", async () => {
    const invitee = await createUser(db, "reuse")
    const { token } = await invite(invitee.email)
    await as(db, invitee, (tx) => tx.query("select public.accept_invitation($1)", [token]))
    await expect(as(db, invitee, (tx) => tx.query("select public.accept_invitation($1)", [token]))).rejects.toThrow(
      /already been used/,
    )
  })

  it("expires", async () => {
    const invitee = await createUser(db, "late")
    const { token, invitation_id } = await invite(invitee.email)
    await db.query("update public.invitations set expires_at = now() - interval '1 minute' where id = $1", [
      invitation_id,
    ])
    await expect(as(db, invitee, (tx) => tx.query("select public.accept_invitation($1)", [token]))).rejects.toThrow(
      /expired/,
    )
    const preview = await as(db, null, (tx) =>
      rows<{ status: string }>(tx, "select status from public.get_invitation($1)", [token]),
    )
    expect(preview[0]!.status).toBe("expired")
  })

  it("can be revoked, and a re-invite replaces the pending one", async () => {
    const invitee = await createUser(db, "revoked")
    const first = await invite(invitee.email)
    const second = await invite(invitee.email)
    await expect(
      as(db, invitee, (tx) => tx.query("select public.accept_invitation($1)", [first.token])),
    ).rejects.toThrow(/revoked/)
    await as(db, owner, (tx) => tx.query("select public.revoke_invitation($1)", [second.invitation_id]))
    await expect(
      as(db, invitee, (tx) => tx.query("select public.accept_invitation($1)", [second.token])),
    ).rejects.toThrow(/revoked/)
  })

  it("refuses to invite someone who is already an active member", async () => {
    await expect(invite(owner.email)).rejects.toThrow(/already a member/)
  })

  it("requires sign-in to accept", async () => {
    const { token } = await invite("anon.accept@example.test")
    await expect(as(db, null, (tx) => tx.query("select public.accept_invitation($1)", [token]))).rejects.toThrow(
      /permission denied/,
    )
  })
})
