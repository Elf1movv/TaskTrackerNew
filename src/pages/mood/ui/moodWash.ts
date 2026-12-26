const colors = ["#fc668b", "#ff9d42", "#8ba6e9", "#2bc7d3", "#28d994"]

export function moodWash(score?: number | null) {
  if (!score) return undefined
  const color = colors[score - 1]
  return { backgroundImage: `linear-gradient(112deg, ${color}14, ${color}45 48%, ${color}99)` }
}
