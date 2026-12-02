import { useMemo, type ReactNode } from "react"
import { useGoals } from "@/entities/goal"
import { selectTodayHabits, useHabits } from "@/entities/habit"
import { selectVisibleReminders, useReminders } from "@/entities/reminder"
import { TodayContext } from "./todayContext"

export function TodayProvider({ children }: { children: ReactNode }) {
  const { goals, isLoaded: goalsLoaded } = useGoals()
  const { habits } = useHabits()
  const { reminders, isLoaded: remindersLoaded } = useReminders()

  const value = useMemo(
    () => ({
      goals: goals.filter(goal => goal.progress < 100),
      goalsLoaded,
      habits: selectTodayHabits(habits),
      reminders: selectVisibleReminders(reminders),
      remindersLoaded,
    }),
    [goals, goalsLoaded, habits, reminders, remindersLoaded],
  )

  return <TodayContext.Provider value={value}>{children}</TodayContext.Provider>
}
