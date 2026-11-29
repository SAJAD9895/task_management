// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, describe, expect, it } from "vitest"

import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "@/config/permissions"
import { createTestDatabase } from "./helpers/db"

let db: PGlite
beforeAll(async () => {
  db = await createTestDatabase()
}, 60_000)

describe("permission catalog", () => {
  it("TypeScript catalog matches the database", async () => {
    const { rows } = await db.query<{ key: string; module: string; label: string }>(
      "select key, module, label from public.permission_catalog order by sort_order",
    )
    expect(rows).toEqual(PERMISSIONS.map(({ key, module, label }) => ({ key, module, label })))
  })

  it.each(Object.entries(DEFAULT_ROLE_PERMISSIONS))(
    "default %s permissions match the database",
    async (role, perms) => {
      const { rows } = await db.query<{ p: string[] }>("select private.default_role_permissions($1) as p", [role])
      expect([...rows[0]!.p].sort()).toEqual([...perms].sort())
    },
  )
})
