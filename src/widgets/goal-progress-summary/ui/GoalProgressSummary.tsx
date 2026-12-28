import { goalDeadlines } from "@/shared/lib/planner"
import { useLocalDay, getTodayKey } from "@/shared/lib/date"
import { Target } from "lucide-react"
import { Link } from "react-router"
import { type Goal } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { GoalProgressRow } from "./components"

export function GoalProgressSummary({ goals, embedded = false }: { goals: Goal[]; embedded?: boolean }) {
  const { t } = useLanguage()
  useLocalDay()
  const today = getTodayKey()

  return (
    <div
      className={
        embedded
          ? "flex min-w-0 flex-col gap-3 p-3"
          : "lg:min-h-[300px] bg-card border border-border rounded-2xl shadow-raised px-5 py-5 pr-9 flex flex-col gap-4"
      }
    >
      {!embedded && <h2 className="text-xl font-bold">{t("goalProgress.title")}</h2>}
      {goals.length > 0 ? (
        <>
          <div className="flex flex-col gap-[18px]">
            {/* First 5 in the Goals tab order (shared reorderGoals), so the
                card never grows past a glance; "All goals" opens the rest. */}
            {goals.slice(0, 5).map(goal => {
              const next = goalDeadlines([goal])
                .filter(m => !m.completed && m.dueDate.slice(0, 10) <= today)
                .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
              return (
                <div key={goal.id} className="min-w-0">
                  <GoalProgressRow goal={goal} />
                  {next && (
                    <Link
                      className="block truncate text-meta text-primary mt-1 hover:underline"
                      to={next.goalRef.href}
                    >
                      {next.dueDate.slice(0, 10)} · {next.title} →
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
          <Link to="/goals" className="mt-auto text-meta font-bold pb-1.5 hover:underline">
            {t("goalProgress.viewAll")} →
          </Link>
        </>
      ) : (
        <div className="flex-1 py-7 px-2 flex flex-col items-center gap-2 text-center">
          <span className="size-11 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
            <Target size={20} strokeWidth={1.75} />
          </span>
          <span className="text-body font-bold">{t("goals.noGoalsYet")}</span>
          <Link to="/goals" className="text-meta font-bold hover:underline">
            {t("goalProgress.addGoal")} →
          </Link>
        </div>
      )}
    </div>
  )
}
