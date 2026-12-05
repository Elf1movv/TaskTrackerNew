import { parse } from "date-fns"
import { type Reminder } from "@/entities/reminder"
import { formatDateKey } from "@/shared/lib/date"

export type CriticalThreshold = "24h" | "1h" | "day"

const THRESHOLD_MS: Record<"24h" | "1h", number> = {
  "24h": 24 * 60 * 60 * 1000,
  "1h": 60 * 60 * 1000,
}

export interface CriticalAlert {
  reminder: Reminder
  threshold: CriticalThreshold
}

// Pure decision function — given the critical, not-yet-completed reminders,
// which thresholds have newly been crossed as of `now`, excluding ones
// already recorded in `shown` (reminderId -> thresholds already alerted).
// When the app catches up, show the nearest threshold. An untimed reminder
// has a single alert on the day it is due.
export function checkCriticalThresholds(
  criticalReminders: Reminder[],
  shown: Record<string, CriticalThreshold[]>,
  now: Date,
): CriticalAlert[] {
  const alerts: CriticalAlert[] = []

  for (const reminder of criticalReminders) {
    const shownForReminder = shown[reminder.id] ?? []

    if (reminder.time) {
      const target = parse(`${reminder.date} ${reminder.time}`, "yyyy-MM-dd HH:mm", now)
      if (Number.isNaN(target.getTime()) || now >= target) continue

      const timeLeft = target.getTime() - now.getTime()
      if (timeLeft <= THRESHOLD_MS["24h"]) {
        const threshold = timeLeft <= THRESHOLD_MS["1h"] ? "1h" : "24h"
        if (!shownForReminder.includes(threshold)) alerts.push({ reminder, threshold })
      }
    } else if (!shownForReminder.includes("day") && reminder.date === formatDateKey(now)) {
      alerts.push({ reminder, threshold: "day" })
    }
  }

  return alerts
}
