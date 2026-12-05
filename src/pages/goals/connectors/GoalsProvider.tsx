import { useMemo, type ReactNode } from "react"
import { useGoals } from "@/entities/goal"
import { isDueSoonOrOverdue, useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { formatTargetDate } from "../lib/formatTargetDate"
import { GoalsContext } from "./goalsContext"

export function GoalsProvider({ children, dueOnly = false }: { children: ReactNode; dueOnly?: boolean }) {
  const { goals } = useGoals()
  const { language } = useLanguage()
  const day = useLocalDay()

  const value = useMemo(
    () => {
      const reference = new Date(day + "T12:00:00")
      return {
        goals: goals
          .filter(goal => !dueOnly || (goal.progress < 100 && isDueSoonOrOverdue(goal.targetDate, reference)))
          .map(goal => ({ ...goal, dueLabel: formatTargetDate(goal.targetDate, language) })),
      }
    },
    [goals, language, dueOnly, day],
  )

  return <GoalsContext.Provider value={value}>{children}</GoalsContext.Provider>
}
