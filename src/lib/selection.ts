/**
 * Works out the next selection after a click on `id`.
 *
 * A plain click toggles that one item. A shift-click applies the clicked item's new
 * state to every item between the last clicked item (the anchor) and this one, so
 * shift-clicking an unselected item selects the range and shift-clicking a selected
 * item deselects it.
 */
export function nextSelection(
  prev: ReadonlySet<string>,
  id: string,
  anchorId: string | null,
  allIds?: readonly string[],
  shiftKey?: boolean
): Set<string> {
  const next = new Set(prev)
  const select = !prev.has(id)

  if (shiftKey && anchorId && allIds) {
    const anchorIndex = allIds.indexOf(anchorId)
    const currentIndex = allIds.indexOf(id)
    if (anchorIndex !== -1 && currentIndex !== -1) {
      const start = Math.min(anchorIndex, currentIndex)
      const end = Math.max(anchorIndex, currentIndex)
      for (let i = start; i <= end; i++) {
        if (select) next.add(allIds[i])
        else next.delete(allIds[i])
      }
      return next
    }
  }

  if (select) next.add(id)
  else next.delete(id)
  return next
}
