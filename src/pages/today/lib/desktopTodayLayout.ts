export const desktopTodayBlocks = ["notes", "reminders", "goals", "habits", "sleep", "mood", "matrix"] as const
export type DesktopTodayBlock = (typeof desktopTodayBlocks)[number]

export interface DesktopTodayLayout {
  order: DesktopTodayBlock[]
  descriptionOpen: boolean
}

export function readDesktopTodayLayout(key: string): DesktopTodayLayout {
  const fallback = { order: [...desktopTodayBlocks], descriptionOpen: true }
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<DesktopTodayLayout> | null
    const order = Array.isArray(saved?.order)
      ? [...new Set(saved.order.filter(block => desktopTodayBlocks.includes(block)))]
      : []
    return {
      order: [...order, ...desktopTodayBlocks.filter(block => !order.includes(block))],
      descriptionOpen: saved?.descriptionOpen !== false,
    }
  } catch {
    return fallback
  }
}

export function saveDesktopTodayLayout(key: string, layout: DesktopTodayLayout) {
  try {
    localStorage.setItem(key, JSON.stringify(layout))
  } catch {
    // The chosen layout stays usable if the browser blocks storage.
  }
}
