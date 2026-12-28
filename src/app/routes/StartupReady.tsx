import { useEffect } from "react"
import { useLocation } from "react-router"
import { usePlans } from "@/entities/calendar-plan"
import { useCategories } from "@/entities/category"
import { useGoals } from "@/entities/goal"
import { useHabits } from "@/entities/habit"
import { useHabitGroups } from "@/entities/habit-group"
import { useNotes } from "@/entities/note"
import { useReminders } from "@/entities/reminder"
import { useTasks } from "@/entities/task"
import { hideSplash, useIsOffline } from "@/shared/lib/pwa"

export function StartupReady() {
  useEffect(() => hideSplash(), [])
  return null
}

function WaitForStartupData() {
  const { pathname } = useLocation()
  const offline = useIsOffline()
  const tasks = useTasks()
  const goals = useGoals()
  const habits = useHabits()
  const reminders = useReminders()
  const notes = useNotes()
  const groups = useHabitGroups()
  const categories = useCategories()
  const plans = usePlans()

  // The navigation shell uses these counts on desktop. Use the same startup
  // gate on every screen size, including a direct launch from a PWA shortcut.
  const required: Array<{ isLoaded: boolean; loadFailed: boolean; hasSnapshot: boolean }> = [
    tasks,
    ...(tasks.requestPlanner ? [] : [goals]),
    habits,
    reminders,
  ]
  if (pathname === "/today") required.push(notes, groups)
  if (pathname === "/habits" || pathname.startsWith("/habits/")) required.push(groups)
  if (pathname === "/calendar") required.push(plans)

  const categoryNeeded = pathname === "/tasks" || pathname === "/calendar"
  const categoriesReady = !categoryNeeded || categories.hasSnapshot || categories.loadFailed
  const ready = offline || (categoriesReady && required.every(collection => collection.isLoaded))
  const failed =
    (categoryNeeded && categories.loadFailed && !categories.hasSnapshot) ||
    required.some(collection => collection.loadFailed && !collection.hasSnapshot)

  const splash = document.getElementById("splash")
  if (splash && !splash.dataset.hiding && !offline && failed) {
    // The existing route error screen gives a retry instead of presenting a
    // failed first fetch as an empty collection. A valid cached copy is enough.
    throw new Error("Unable to load the initial screen")
  }

  return ready ? <StartupReady /> : null
}

export function StartupDataReady() {
  return document.getElementById("splash") ? <WaitForStartupData /> : null
}
