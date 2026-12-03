import { useEffect, useRef, useState } from "react"
import { usePlans } from "@/entities/calendar-plan"
import { useGoals } from "@/entities/goal"
import { useHabits } from "@/entities/habit"
import { useReminders } from "@/entities/reminder"
import { useTasks } from "@/entities/task"
import { checkConnection, useIsOffline } from "@/shared/lib/pwa"

export function useDesktopCalendarAvailability(enabled: boolean) {
  const plans = usePlans()
  const tasks = useTasks()
  const goals = useGoals()
  const habits = useHabits()
  const reminders = useReminders()
  const offline = useIsOffline()
  const [retrying, setRetrying] = useState(false)
  const wasOffline = useRef(offline)
  const collections = [
    { ...plans, refresh: plans.refreshPlans },
    { ...tasks, refresh: tasks.refreshTasks },
    goals,
    { ...habits, refresh: habits.refreshHabits },
    { ...reminders, refresh: reminders.refreshReminders },
  ]
  const hasSnapshot = collections.some(collection => collection.hasSnapshot)
  const loading =
    !offline && collections.some(collection => !collection.hasSnapshot && !collection.loadFailed)
  const unavailable = !hasSnapshot && (offline || !loading)
  const partialFailure =
    !offline &&
    !loading &&
    hasSnapshot &&
    collections.some(collection => !collection.hasSnapshot && collection.loadFailed)
  const missing = collections.filter(collection => !collection.hasSnapshot || collection.loadFailed)

  useEffect(() => {
    const restored = wasOffline.current && !offline
    wasOffline.current = offline
    if (enabled && restored && !retrying) {
      void Promise.allSettled(missing.map(collection => collection.refresh()))
    }
  })

  async function retry() {
    setRetrying(true)
    try {
      if (!offline || (await checkConnection())) {
        await Promise.allSettled(missing.map(collection => collection.refresh()))
      }
    } finally {
      setRetrying(false)
    }
  }

  return { offline, loading, unavailable, partialFailure, retrying, retry }
}
