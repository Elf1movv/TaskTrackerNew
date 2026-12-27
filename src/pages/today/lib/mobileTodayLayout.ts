export const todayBlocks = ["notes", "focus", "habits", "sleep", "mood", "matrix"] as const
export type TodayBlock = (typeof todayBlocks)[number]
export type TodayFocusMode = "goals" | "reminders"
export type TodayHabitView = "grid" | "list"

export type MobileTodayLayout = {
  order: TodayBlock[]
  collapsed: TodayBlock[]
  focusMode?: TodayFocusMode
  habitView?: TodayHabitView
}

function blockList(value: unknown): TodayBlock[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((block): block is TodayBlock => todayBlocks.includes(block)))]
}

export function readMobileTodayLayout(key: string): MobileTodayLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<MobileTodayLayout> | null
    const order = blockList(saved?.order)
    return {
      order: [...order, ...todayBlocks.filter(block => !order.includes(block))],
      collapsed: blockList(saved?.collapsed),
      focusMode:
        saved?.focusMode === "goals" || saved?.focusMode === "reminders" ? saved.focusMode : undefined,
      habitView: saved?.habitView === "grid" ? "grid" : "list",
    }
  } catch {
    return { order: [...todayBlocks], collapsed: [] }
  }
}

export function saveMobileTodayLayout(key: string, layout: MobileTodayLayout) {
  try {
    localStorage.setItem(key, JSON.stringify(layout))
  } catch {
    // The current view remains usable if the browser blocks storage.
  }
}
