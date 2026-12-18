import type { Action } from "./timer"

// Read the pre-database format once. Never write session data to browser storage.
export function legacyBatch(userId: string) {
  const base = "mytracker:pomodoro:" + userId
  const prefix = "mytracker:focus:" + encodeURIComponent(userId) + ":"
  const pending = new Map<string, string>()
  const command: Extract<Action, { type: "import" }> = { type: "import", rows: [] }
  function get(key: string) {
    const raw = localStorage.getItem(key)
    if (raw !== null) pending.set(key, raw)
    return raw
  }
  try {
    const timer = get(base),
      sound = get(base + ":sound")
    if (sound !== null) command.sound = sound !== "off"
    if (timer) command.timer = JSON.parse(timer)
    for (let i = 0; i < localStorage.length && command.rows.length < 100; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      const value = get(key)
      if (value) command.rows.push({ ...JSON.parse(value), id: key.slice(prefix.length) })
    }
  } catch (error) {
    if (error instanceof SyntaxError) throw error
    return null
  }
  if (!pending.size) return null
  return {
    command,
    clear() {
      for (const [key, value] of pending) {
        if (localStorage.getItem(key) === value) localStorage.removeItem(key)
      }
    },
  }
}
