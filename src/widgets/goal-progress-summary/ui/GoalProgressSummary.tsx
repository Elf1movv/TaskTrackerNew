import { goalDeadlines } from "@/shared/lib/planner"
import { useLocalDay, getTodayKey } from "@/shared/lib/date"
import { Target, CircleCheckBig, Circle } from "lucide-react"
import { Link } from "react-router"
import { type Goal, goalTasks, splitTasks, toggleGoalRow, useGoals } from "@/entities/goal"
import { useIsOffline } from "@/shared/lib/pwa"
import { useLanguage } from "@/shared/lib/i18n"
import { GoalProgressRow } from "./components"

export function GoalProgressSummary({ goals, embedded = false }: { goals: Goal[]; embedded?: boolean }) {
  const { t } = useLanguage()
  const offline = useIsOffline()
  const { saveTree } = useGoals()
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
          <div className="flex flex-col divide-y divide-border">
            {/* First 5 in the Goals tab order (shared reorderGoals), so the
                card never grows past a glance; "All goals" opens the rest. */}
            {goals.slice(0, 5).map(goal => {
              const rows = goalTasks(goal)
              const next = goalDeadlines([goal])
                .filter(
                  m =>
                    m.dueDate.slice(0, 10) <= today &&
                    (m.goalRef.childId || !rows.find(r => r.id === m.goalRef.rowId)?.children.length),
                )
                .sort(
                  (a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate),
                )[0]
              return (
                <div key={goal.id} className="min-w-0 pt-2 pb-3">
                  <GoalProgressRow goal={goal} />
                  {next && (
                    <div className="flex items-center gap-1 mt-1 text-primary">
                      <button
                        disabled={offline || !saveTree}
                        type="button"
                        className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-fill"
                        aria-label={next.title}
                        aria-pressed={next.completed}
                        onClick={() => {
                          const tree = splitTasks(
                            rows.map(row =>
                              row.id === next.goalRef.rowId ? toggleGoalRow(row, next.goalRef.childId) : row,
                            ),
                          )
                          void saveTree?.(goal, tree.milestones, tree.subgoals)
                        }}
                      >
                        {next.completed ? <CircleCheckBig size={16} /> : <Circle size={16} />}
                      </button>
                      <Link
                        className="min-w-0 truncate text-[13px] font-semibold hover:underline"
                        to={next.goalRef.href}
                      >
                        {next.title} · {next.dueDate === today ? t("common.today") : next.dueDate}
                      </Link>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {goals.length > 5 && (
            <Link to="/goals" className="mt-auto text-meta font-bold pb-1.5 hover:underline">
              {t("goalProgress.viewAll")} →
            </Link>
          )}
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
