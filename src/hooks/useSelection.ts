"use client"

import { useState, useCallback } from "react"
import { nextSelection } from "@/lib/selection"

export function useSelection() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null)

  const toggle = useCallback(
    (id: string, allIds?: string[], shiftKey?: boolean) => {
      setSelectedIds((prev) => nextSelection(prev, id, lastSelectedId, allIds, shiftKey))
      setLastSelectedId(id)
    },
    [lastSelectedId]
  )

  const selectAll = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids))
  }, [])

  const deselectAll = useCallback(() => {
    setSelectedIds(new Set())
    setLastSelectedId(null)
  }, [])

  const isSelected = useCallback(
    (id: string) => selectedIds.has(id),
    [selectedIds]
  )

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    hasSelection: selectedIds.size > 0,
    toggle,
    selectAll,
    deselectAll,
    isSelected,
  }
}
