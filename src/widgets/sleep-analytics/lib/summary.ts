import type { SleepEntry } from "@/entities/sleep"

export function average(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

const clocks = new Map<string, Intl.DateTimeFormat>()
function wakeTime(entry: SleepEntry) {
  const zone = entry.endZone
  let clock = clocks.get(zone)
  if (!clock) {
    clock = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
    clocks.set(zone, clock)
  }
  const parts = Object.fromEntries(clock.formatToParts(new Date(entry.endAt!)).map(p => [p.type, p.value]))
  return {
    day: parts.year + "-" + parts.month + "-" + parts.day,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

type Night = {
  main: number
  nap: number
  ratings: number[]
  goal: number | null
  intervals: { from: number; to: number }[]
}

export function byDay(entries: SleepEntry[]) {
  const days = new Map<string, Night>()
  const complete = entries.filter(e => e.endAt).sort((a, b) => Date.parse(a.endAt!) - Date.parse(b.endAt!))
  for (const entry of complete) {
    const { day, minute } = wakeTime(entry)
    const duration = (Date.parse(entry.endAt!) - Date.parse(entry.startAt)) / 60000
    const night: Night = days.get(day) ?? { main: 0, nap: 0, ratings: [], goal: null, intervals: [] }
    night[entry.kind] += duration
    if (entry.quality != null) night.ratings.push(entry.quality)
    if (entry.kind === "main") {
      night.goal = entry.goalMinutes
      // Clock axis uses the wake zone and elapsed minutes, including on DST changes.
      night.intervals.push({ from: minute - duration, to: minute })
    }
    days.set(day, night)
  }
  return days
}

export function summarize(days: Night[]) {
  const main = days.filter(d => d.main > 0)
  const goals = main.filter(d => d.goal != null)
  const ratings = days.flatMap(d => d.ratings)
  return {
    count: days.length,
    main: average(main.map(d => d.main)),
    nap: average(days.map(d => d.nap)),
    total: average(days.map(d => d.main + d.nap)),
    quality: average(ratings),
    ratings: ratings.length,
    goal: average(goals.map(d => d.goal!)),
    hits: goals.filter(d => d.main >= d.goal!).length,
    goals: goals.length,
    intervals: main.flatMap(d => d.intervals),
  }
}
