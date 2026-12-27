import { useState } from "react"

export const names = ["waves", "breath", "flow", "aurora"] as const
export type Scene = (typeof names)[number]
const preference = "mytracker-pomodoro-background"

export function useScene() {
  const [scene, setScene] = useState<Scene>(() => {
    try {
      const stored = localStorage.getItem(preference)
      return names.find(key => key === stored) ?? "waves"
    } catch {
      return "waves"
    }
  })
  function change(key: string) {
    const next = names.find(name => name === key)
    if (!next) return
    setScene(next)
    try {
      localStorage.setItem(preference, next)
    } catch {
      // The selection still works when browser storage is disabled.
    }
  }
  return { scene, change }
}
