import { describe, expect, it } from "vitest"

import { createBusinessSchema, slugify } from "../schemas"

describe("slugify", () => {
  it.each([
    ["Sunrise Traders & Co.", "sunrise-traders-co"],
    ["  Café   Délice ", "cafe-delice"],
    ["123 Main St", "123-main-st"],
    ["---", ""],
  ])("%s → %s", (input, expected) => {
    expect(slugify(input)).toBe(expected)
  })

  it("respects the 48 character limit without a trailing hyphen", () => {
    const slug = slugify("a".repeat(47) + " b")
    expect(slug.length).toBeLessThanOrEqual(48)
    expect(slug.endsWith("-")).toBe(false)
  })
})

describe("createBusinessSchema", () => {
  const valid = { name: "Sunrise Traders", slug: "sunrise-traders", currency: "INR", timezone: "Asia/Kolkata" }
  it("accepts a valid business", () => {
    expect(createBusinessSchema.safeParse(valid).success).toBe(true)
  })
  it.each([
    [{ slug: "Has Spaces" }],
    [{ slug: "ab" }],
    [{ slug: "double--hyphen" }],
    [{ timezone: "Mars/Olympus" }],
    [{ currency: "inr" }],
  ])("rejects %j", (patch) => {
    expect(createBusinessSchema.safeParse({ ...valid, ...patch }).success).toBe(false)
  })
})
