import { describe, expect, it } from "vitest"

import { isGuestOnlyPath, isPublicPath, safeNextPath } from "@/lib/auth/routes"

describe("safeNextPath (open-redirect guard)", () => {
  it.each([
    ["/employees", "/employees"],
    ["/invite/abc?x=1", "/invite/abc?x=1"],
    ["/tasks#top", "/tasks#top"],
  ])("allows same-origin path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/\u0000x",
    "",
  ])("rejects %s", (input) => {
    expect(safeNextPath(input)).toBe("/dashboard")
  })

  it("uses the given fallback", () => {
    expect(safeNextPath(null, "/onboarding")).toBe("/onboarding")
  })
})

describe("route classification", () => {
  it("public paths", () => {
    expect(isPublicPath("/login")).toBe(true)
    expect(isPublicPath("/invite/0123")).toBe(true)
    expect(isPublicPath("/auth/callback")).toBe(true)
    expect(isPublicPath("/dashboard")).toBe(false)
    expect(isPublicPath("/reset-password")).toBe(false)
    expect(isPublicPath("/admin")).toBe(false)
  })

  it("guest-only paths", () => {
    expect(isGuestOnlyPath("/login")).toBe(true)
    expect(isGuestOnlyPath("/invite/x")).toBe(false)
  })
})
