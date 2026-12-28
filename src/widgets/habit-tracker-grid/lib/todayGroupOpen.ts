import { useCallback, useState } from "react"

// Desktop opens the week by default. Keep explicit choices for this tab.
const STORAGE_KEY = "mytracker-today-habit-groups-open"

function readOpenMap(): Record<string, boolean> {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}")
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function useTodayGroupOpen(groupId: string, initiallyOpen = false) {
  const [isOpen, setIsOpenState] = useState(() => readOpenMap()[groupId] ?? initiallyOpen)
  const setIsOpen = useCallback(
    (open: boolean) => {
      setIsOpenState(open)
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readOpenMap(), [groupId]: open }))
      } catch {
        // Blocked storage: the block still toggles, it just won't be remembered.
      }
    },
    [groupId],
  )
  return [isOpen, setIsOpen] as const
}
