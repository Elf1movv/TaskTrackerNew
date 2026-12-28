import { useEffect } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { useGoals } from "@/entities/goal"
import { useTasks } from "@/entities/task"
import { isDueSoonOrOverdue, getTodayKey, useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"

const STORAGE_KEY_PREFIX = "mytracker-reminders-shown-"

interface ShownToday {
  tasks?: boolean
  goals?: boolean
}

// Keyed by user id, not just date — a shared browser with two different
// accounts logged in on the same day must not let the first account's
// toast silently suppress the second account's.
function storageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}-${getTodayKey()}`
}

function readShownToday(userId: string): ShownToday {
  try {
    const stored = localStorage.getItem(storageKey(userId))
    return stored ? (JSON.parse(stored) as ShownToday) : {}
  } catch {
    return {}
  }
}

function markShownToday(userId: string, patch: ShownToday) {
  try {
    const current = readShownToday(userId)
    localStorage.setItem(storageKey(userId), JSON.stringify({ ...current, ...patch }))
  } catch {
    // localStorage can throw in private/blocked-storage contexts — the
    // reminder just won't be deduped across reloads this session.
  }
}

// Once per category and per local day, after the startup screen is gone.
export function DueDateReminders({ userId }: { userId: string }) {
  const { tasks, isLoaded: tasksLoaded, summary, requestPlanner } = useTasks()
  const { goals: allGoals, isLoaded } = useGoals()
  const goals = summary?.planner?.goals ?? allGoals
  const goalsLoaded = requestPlanner ? !!summary?.planner : isLoaded
  const dueCount = summary?.planner?.dueCount
  const { t } = useLanguage()
  const navigate = useNavigate()
  const day = useLocalDay()

  useEffect(() => {
    if (!tasksLoaded || !goalsLoaded) return

    const shown = readShownToday(userId)

    const dueTasks =
      dueCount ?? tasks.filter(task => !task.completed && isDueSoonOrOverdue(task.dueDate)).length
    if (dueTasks > 0 && !shown.tasks) {
      toast(t("reminders.tasksDueSoon", { count: dueTasks }), {
        description: t("notifications.dueFilter"),
        action: { label: t("notifications.open"), onClick: () => navigate("/tasks?category=all&due=1") },
      })
      markShownToday(userId, { tasks: true })
    }

    const dueGoals = goals.filter(goal => goal.progress < 100 && isDueSoonOrOverdue(goal.targetDate))
    if (dueGoals.length > 0 && !shown.goals) {
      toast(t("reminders.goalsDueSoon", { count: dueGoals.length }), {
        description: t("notifications.dueFilter"),
        action: { label: t("notifications.open"), onClick: () => navigate("/goals?due=1") },
      })
      markShownToday(userId, { goals: true })
    }
  }, [tasks, goals, dueCount, tasksLoaded, goalsLoaded, t, navigate, userId, day])

  return null
}
