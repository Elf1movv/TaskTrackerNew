export const moodColors = ["#ffacbb", "#ffca92", "#b8dcf5", "#89e1e4", "#86e4b7"] as const

export function moodColor(score?: number | null) {
  return score == null ? undefined : moodColors[Math.round(score) - 1]
}

export function moodWash(score?: number | null) {
  if (!score) return undefined
  return { backgroundColor: moodColor(score), color: "#1c3049", "--muted-foreground": "#314962" }
}
