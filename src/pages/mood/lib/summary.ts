import { moodDay, moodFactors, type MoodEntry } from "@/entities/mood"

function average(values: number[]) {
  return values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null
}

export function indexDays(entries: MoodEntry[]) {
  const days = new Map<string, MoodEntry[]>()
  for (const e of entries) {
    const key = moodDay(e)
    const group = days.get(key)
    if (group) group.push(e)
    else days.set(key, [e])
  }
  return days
}

export function summarize(groups: MoodEntry[][]) {
  const logged = groups.filter(g => g.length)
  const entries = logged.flat()
  const quality = average(logged.map(day => average(day.map(e => e.score))!))
  let min = 5,
    max = 1
  for (const e of entries) {
    min = Math.min(min, e.score)
    max = Math.max(max, e.score)
  }
  return { entries, quality, min, max, count: logged.length }
}

export function factorsFor(entries: MoodEntry[]) {
  return moodFactors
    .map(factor => {
      const items = entries.filter(e => e.factors.includes(factor))
      return { factor, items, days: indexDays(items).size, mean: average(items.map(e => e.score)) }
    })
    .filter(g => g.items.length)
    .sort((a, b) => b.items.length - a.items.length)
}
