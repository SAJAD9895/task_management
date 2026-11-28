import { describe, expect, it } from "vitest"

import { formatMoney, initials, isDecimalString } from "@/lib/format"

describe("formatMoney", () => {
  it("formats INR with Indian digit grouping", () => {
    expect(formatMoney("123456.5", "INR", "en-IN")).toBe("₹1,23,456.50")
  })

  it("formats USD with western grouping", () => {
    expect(formatMoney("1234567.89", "USD", "en-US")).toBe("$1,234,567.89")
  })

  it("keeps the sign on negative amounts", () => {
    expect(formatMoney("-250.00", "USD", "en-US")).toBe("-$250.00")
  })

  it("does not print negative zero", () => {
    expect(formatMoney("-0.00", "USD", "en-US")).toBe("$0.00")
  })

  it("is exact for the largest NUMERIC(18,2) value (beyond float precision)", () => {
    // 9999999999999999.99 cannot be represented as a JS number.
    expect(formatMoney("9999999999999999.99", "USD", "en-US")).toBe("$9,999,999,999,999,999.99")
  })

  it("rejects floats with more than two decimals and non-numeric input", () => {
    expect(() => formatMoney("10.005", "USD")).toThrow()
    expect(() => formatMoney("abc", "USD")).toThrow()
    expect(() => formatMoney("1e5", "USD")).toThrow()
  })
})

describe("isDecimalString", () => {
  it.each([
    ["100", true],
    ["100.5", true],
    ["-3.25", true],
    ["1.234", false],
    ["", false],
    ["1,000", false],
  ])("%s → %s", (value, expected) => {
    expect(isDecimalString(value)).toBe(expected)
  })
})

describe("initials", () => {
  it.each([
    ["Asha Menon", "AM"],
    ["  ravi  ", "R"],
    ["Mary Ann de Souza", "MS"],
    ["", "?"],
  ])("%s → %s", (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
