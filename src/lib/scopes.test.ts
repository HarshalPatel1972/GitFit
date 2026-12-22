import { describe, expect, it } from "vitest"
import { BASE_SCOPE, DELETE_SCOPE, canDelete, parseScopes } from "@/lib/scopes"

describe("scopes", () => {
  it("does not ask for delete access at sign-in", () => {
    expect(parseScopes(BASE_SCOPE)).not.toContain(DELETE_SCOPE)
  })

  it("parses GitHub's comma-separated scope list", () => {
    expect(parseScopes("repo,delete_repo,read:org")).toEqual(["repo", "delete_repo", "read:org"])
    expect(parseScopes("repo, read:org")).toEqual(["repo", "read:org"])
    expect(parseScopes("")).toEqual([])
  })

  it("returns null when the scopes are unknown", () => {
    expect(parseScopes(undefined)).toBeNull()
    expect(parseScopes(42)).toBeNull()
  })

  it("allows deleting only with delete_repo, or for older sessions with unknown scopes", () => {
    expect(canDelete(["repo", "delete_repo"])).toBe(true)
    expect(canDelete(["repo", "read:org"])).toBe(false)
    expect(canDelete([])).toBe(false)
    expect(canDelete(null)).toBe(true)
  })
})
