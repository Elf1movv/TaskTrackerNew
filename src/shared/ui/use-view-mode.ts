import { useState } from "react"
export function useViewMode(key: string) {
  const [active, set] = useState(() => {
    try {
      return localStorage.getItem(key) === "1"
    } catch {
      return false
    }
  })
  return [
    active,
    () => {
      set(!active)
      try {
        localStorage.setItem(key, active ? "0" : "1")
      } catch {
        /* session only */
      }
    },
  ] as const
}
