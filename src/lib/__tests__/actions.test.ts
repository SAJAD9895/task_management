import { describe, expect, it } from "vitest"
import { z } from "zod"

import { dbErrorMessage, FORBIDDEN_MESSAGE, validationFailure } from "@/lib/actions"

describe("dbErrorMessage", () => {
  it("never leaks raw RLS / privilege errors", () => {
    expect(
      dbErrorMessage({ code: "42501", message: 'new row violates row-level security policy for table "departments"' }),
    ).toBe(FORBIDDEN_MESSAGE)
    expect(dbErrorMessage({ code: "42501", message: "permission denied for table businesses" })).toBe(FORBIDDEN_MESSAGE)
  })

  it("passes through our own human-readable database messages", () => {
    expect(dbErrorMessage({ code: "42501", message: "A business must keep at least one active owner" })).toBe(
      "A business must keep at least one active owner",
    )
    expect(dbErrorMessage({ code: "22023", message: "This invitation has expired" })).toBe(
      "This invitation has expired",
    )
  })

  it("hides unknown errors behind a generic message", () => {
    expect(dbErrorMessage({ code: "XX000", message: "internal: relation foo" }, "Nope")).toBe("Nope")
    expect(dbErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "x"' })).toBe(
      "That already exists.",
    )
  })
})

describe("validationFailure", () => {
  it("groups Zod issues by field", () => {
    const result = z.object({ email: z.email(), name: z.string().min(2) }).safeParse({ email: "x", name: "" })
    expect(result.success).toBe(false)
    if (result.success) return
    const failure = validationFailure(result.error)
    expect(failure.ok).toBe(false)
    if (failure.ok) return
    expect(Object.keys(failure.fieldErrors ?? {}).sort()).toEqual(["email", "name"])
  })
})
