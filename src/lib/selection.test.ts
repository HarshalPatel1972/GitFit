import { describe, expect, it } from "vitest"
import { nextSelection } from "@/lib/selection"

const ids = ["a", "b", "c", "d", "e"]
const sorted = (s: Set<string>) => [...s].sort()

describe("nextSelection", () => {
  it("toggles a single item on a plain click", () => {
    expect(sorted(nextSelection(new Set(), "b", null, ids))).toEqual(["b"])
    expect(sorted(nextSelection(new Set(["b"]), "b", "b", ids))).toEqual([])
  })

  it("selects a range when shift-clicking an unselected item", () => {
    expect(sorted(nextSelection(new Set(["b"]), "d", "b", ids, true))).toEqual(["b", "c", "d"])
    // Works in either direction
    expect(sorted(nextSelection(new Set(["d"]), "b", "d", ids, true))).toEqual(["b", "c", "d"])
  })

  it("deselects a range when shift-clicking a selected item", () => {
    const all = new Set(ids)
    expect(sorted(nextSelection(all, "d", "b", ids, true))).toEqual(["a", "e"])
  })

  it("leaves items outside the range alone", () => {
    expect(sorted(nextSelection(new Set(["a", "e"]), "d", "b", ids, true))).toEqual(["a", "b", "c", "d", "e"])
  })

  it("falls back to a plain toggle when the anchor is gone from the list", () => {
    expect(sorted(nextSelection(new Set(["z"]), "c", "z", ids, true))).toEqual(["c", "z"])
  })

  it("does not change the previous set", () => {
    const prev = new Set(["a"])
    nextSelection(prev, "c", "a", ids, true)
    expect(sorted(prev)).toEqual(["a"])
  })
})
