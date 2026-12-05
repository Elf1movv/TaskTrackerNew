import { addDays } from "./schedule.js"

export interface HabitForPush {
  id: string
  title: string
  activeDays: number[]
  completedDates: string[]
}

export interface HabitPrompt {
  id: string
  title: string
  streak: number
}

const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay()

export function habitPromptForDay(habits: HabitForPush[], today: string): HabitPrompt | undefined {
  let best: HabitPrompt | undefined
  for (const habit of habits) {
    const activeDays = new Set(habit.activeDays)
    const completed = new Set(habit.completedDates)
    if (!activeDays.has(weekday(today)) || completed.has(today)) continue

    let streak = 0
    for (let date = addDays(today, -1), days = 0; days < 3650; date = addDays(date, -1), days++) {
      if (!activeDays.has(weekday(date))) continue
      if (!completed.has(date)) break
      streak++
    }
    if (streak > (best?.streak ?? 0)) best = { id: habit.id, title: habit.title, streak }
  }
  return best
}

export function isReturnPromptDue(activity: Date | null, promptedFor: Date | null, now: Date): boolean {
  return activity !== null &&
    now.getTime() - activity.getTime() >= 7 * 86_400_000 &&
    promptedFor?.getTime() !== activity.getTime()
}
