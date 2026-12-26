export const moodColors = ["#ffacbb", "#ffca92", "#b8dcf5", "#89e1e4", "#86e4b7"] as const

export function moodColor(score?: number | null) {
  return score == null ? undefined : moodColors[Math.round(score) - 1]
}

export function moodCell(score?: number | null) {
  if (!score) return undefined
  return { backgroundColor: moodColor(score), color: "#1c3049", "--muted-foreground": "#314962" }
}

export function moodWash(score?: number | null) {
  const color = moodColor(score)
  if (!color) return undefined
  return {
    backgroundColor: "var(--card)",
    backgroundImage: `linear-gradient(var(--mood-angle, 68deg), color-mix(in srgb, ${color} var(--mood-strength, 100%), var(--card)), ${color}55 52%, ${color}0d)`,
    color: "var(--foreground)",
    "--muted-foreground": "var(--mood-caption, #314962)",
  }
}
