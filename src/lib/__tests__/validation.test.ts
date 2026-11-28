import { describe, expect, it } from "vitest"

import { emailAddress, moneyString, requiredText } from "@/lib/validation"

describe("moneyString", () => {
  it.each(["1", "1250", "1250.5", "1250.50", "0.01"])("accepts %s", (v) => {
    expect(moneyString.safeParse(v).success).toBe(true)
  })

  it.each(["0", "0.00", "-5", "12.345", "1e3", "abc", "", "12345678901234567"])("rejects %s", (v) => {
    expect(moneyString.safeParse(v).success).toBe(false)
  })

  it("keeps the value a string (never a float)", () => {
    expect(moneyString.parse(" 99.90 ")).toBe("99.90")
  })
})

describe("requiredText", () => {
  it("trims and requires content", () => {
    const schema = requiredText("Title", 5)
    expect(schema.safeParse("   ").success).toBe(false)
    expect(schema.safeParse("toolong").success).toBe(false)
    expect(schema.parse("  ok ")).toBe("ok")
  })
})

describe("emailAddress", () => {
  it("normalises case and rejects invalid addresses", () => {
    expect(emailAddress.parse(" Owner@Example.COM ")).toBe("owner@example.com")
    expect(emailAddress.safeParse("not-an-email").success).toBe(false)
  })
})
