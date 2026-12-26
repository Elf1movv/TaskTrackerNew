const colors = ["#ffacbb", "#ffca92", "#b8dcf5", "#89e1e4", "#86e4b7"]

export function moodWash(score?: number | null) {
  if (!score) return undefined
  return { backgroundColor: colors[score - 1], color: "#1c3049", "--muted-foreground": "#314962" }
}
