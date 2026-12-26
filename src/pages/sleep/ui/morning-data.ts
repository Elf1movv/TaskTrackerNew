import { parseISO, subDays, format } from "date-fns"
import type { SleepEntry } from "@/entities/sleep"
import { byDay } from "@/widgets/sleep-analytics"

const clock = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })

// Average around midnight, so 23:50 and 00:10 give 00:00.
function meanClock(times: string[]) {
  const angles = times.map(value => {
    const [h, m] = value.split(":").map(Number)
    return ((60 * h + m) * Math.PI) / 720
  })
  const x = angles.reduce((sum, a) => sum + Math.cos(a), 0),
    y = angles.reduce((sum, a) => sum + Math.sin(a), 0)
  if (Math.hypot(x, y) < 1e-8) return "—"
  const minutes = (Math.round((Math.atan2(y, x) * 720) / Math.PI) + 1440) % 1440
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
}

export function morningData(entries: SleepEntry[], today: string, selected: string) {
  const first = format(subDays(parseISO(today), 6), "yyyy-MM-dd")
  const grouped = new Map<string, SleepEntry[]>()
  let last: SleepEntry | undefined
  let lastDay = today
  for (const entry of entries) {
    if (!entry.endAt) continue
    const key = new Date(entry.endAt).toLocaleDateString("sv-SE", { timeZone: entry.endZone })
    if ((!selected || key === selected) && (!last || Date.parse(entry.endAt) > Date.parse(last.endAt!))) {
      last = entry
      lastDay = key
    }
    if (entry.kind !== "main") continue
    const list = grouped.get(key) ?? []
    list.push(entry)
    grouped.set(key, list)
  }
  const days = byDay(entries)
  const keys = [...grouped.keys()].sort()
  const date = selected || lastDay
  const nights = keys.filter(key => key >= first && key <= today)
  const goals = nights.filter(key => days.get(key)?.goal != null)
  const hits = goals.filter(key => days.get(key)!.main >= days.get(key)!.goal!).length
  function bounds(key: string) {
    const records = grouped.get(key)
    if (!records) return null
    const start = records.reduce((a, b) => (a.startAt < b.startAt ? a : b))
    const end = records.reduce((a, b) => (a.endAt! > b.endAt! ? a : b))
    return {
      start: clock(start.startAt, start.startZone),
      end: clock(end.endAt!, end.endZone),
      score: end.quality,
      count: records.length,
    }
  }
  const week = nights.map(key => bounds(key)!)
  return {
    date,
    night: days.get(date),
    napMinutes: last?.kind === "nap" ? (Date.parse(last.endAt!) - Date.parse(last.startAt)) / 60000 : null,
    times:
      last?.kind === "nap"
        ? {
            start: clock(last.startAt, last.startZone),
            end: clock(last.endAt!, last.endZone),
            count: 1,
            score: last.quality,
          }
        : bounds(date),
    meanStart: meanClock(week.map(n => n.start)),
    meanEnd: meanClock(week.map(n => n.end)),
    hits,
    goals: goals.length,
    days,
  }
}
