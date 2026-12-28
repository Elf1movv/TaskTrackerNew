import { lazy, Suspense } from "react"
import { format } from "date-fns"
import { NavLink, useMatch } from "react-router"
import { getTaskCompletionsByDay, isCompletedToday, useTasks } from "@/entities/task"
import { useGoals } from "@/entities/goal"
import { getHabitCompletionsByDay, selectTodayHabits, useHabits } from "@/entities/habit"
import { formatDateKey, getLastNDays, getTodayKey } from "@/shared/lib/date"
import {
  capitalizeFirst,
  getDateLocale,
  getWeekdayLabels,
  useLanguage,
  type TranslationKey,
} from "@/shared/lib/i18n"
import { BrandMark } from "@/shared/ui/brand-mark"
import { useIsMobile } from "@/shared/ui/use-mobile"
import type { WeeklyActivityPoint } from "@/shared/ui/weekly-activity-chart"
import { groups } from "../model/navItems"
import styles from "./SidebarNav.module.css"

// The chart library (Recharts) is a big part of the code and the sidebar is
// desktop-only — phones never download it (speed iteration 2026-11-18).
const WeeklyActivityChart = lazy(() =>
  import("@/shared/ui/weekly-activity-chart").then(m => ({ default: m.WeeklyActivityChart })),
)

export function SidebarNav() {
  const dashboard = !!useMatch("/today")
  const isMobile = useIsMobile()
  const { tasks, omittedCount, summary } = useTasks()
  const { habits } = useHabits()
  const { goals } = useGoals()
  const { language, t } = useLanguage()

  const today = getTodayKey()
  // Each number reads the same as the screen it points to (audit П1–П3):
  // tasks done today = "выполнено" in the Tasks header; habits = only the
  // ones scheduled for today, like Today's "1 из 3 сегодня"; goals = active.
  const openTasksCount = summary?.planner?.openCount ?? tasks.filter(task => !task.completed).length
  const tasksDoneToday =
    tasks.filter(task => task.completed && isCompletedToday(task)).length + (omittedCount?.(null, today) ?? 0)
  const habitsToday = selectTodayHabits(habits)
  const activeGoalsCount = (summary?.planner?.goals ?? goals).filter(goal => goal.progress < 100).length

  const stats: { labelKey: TranslationKey; value: string }[] = [
    { labelKey: "sidebar.statTasksDone", value: String(tasksDoneToday) },
    {
      labelKey: "sidebar.statHabits",
      value: `${habitsToday.filter(h => h.completedDates.includes(today)).length} / ${habitsToday.length}`,
    },
    { labelKey: "sidebar.statActiveGoals", value: String(activeGoalsCount) },
  ]

  const last7Days = getLastNDays(7, new Date())
  const taskCounts = getTaskCompletionsByDay(tasks, last7Days)
  const habitCounts = getHabitCompletionsByDay(habits, last7Days)
  const weekdayLabels = getWeekdayLabels(language)
  const chartData: WeeklyActivityPoint[] = last7Days.map((day, i) => ({
    label: weekdayLabels[(day.getDay() + 6) % 7],
    value: taskCounts[i] + (omittedCount?.(null, formatDateKey(day)) ?? 0) + habitCounts[i],
  }))

  const badgeCounts: Partial<Record<string, number>> = {
    "/tasks": openTasksCount,
    "/goals": activeGoalsCount,
  }

  return (
    <aside
      data-today-nav={dashboard || undefined}
      className={`${styles.sidebar} hidden md:flex ${dashboard ? "w-[248px]" : "w-[264px]"} shrink-0 flex-col overflow-y-auto bg-sidebar border-r border-sidebar-border px-4`}
    >
      <div className={`${styles.brand} flex items-center gap-3 px-2`}>
        <BrandMark size={36} iconSize={20} radius={10} />
        <div className="flex flex-col">
          <span className="text-base font-bold">MyTracker</span>
          {!dashboard && (
            <span className="text-xs text-tertiary">
              {/* LLLL = standalone month ("ноябрь"); MMMM is the "8 ноября" form */}
              {capitalizeFirst(format(new Date(), "LLLL yyyy", { locale: getDateLocale(language) }))}
            </span>
          )}
        </div>
      </div>

      <nav className="flex flex-col gap-0.5">
        {groups.map(group => (
          <div key={group.label}>
            <div className={`${styles.heading} px-3 text-meta font-semibold text-tertiary`}>
              {t(group.label)}
            </div>
            {group.items.map(({ path, labelKey, Icon }) => (
              <NavLink
                key={path}
                to={path}
                className={({ isActive }) =>
                  `${styles.link} flex items-center gap-3 rounded-md px-3 text-body transition-colors ${
                    isActive
                      ? "bg-primary-soft text-primary font-semibold"
                      : "text-muted-foreground font-medium"
                  }`
                }
              >
                <Icon size={18} strokeWidth={1.75} />
                <span className="flex-1">{t(labelKey)}</span>
                {badgeCounts[path] !== undefined && (
                  <span className="text-xs font-semibold text-tertiary">{badgeCounts[path]}</span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <section className={`${styles.summary} flex flex-col border-t border-border`}>
        <div
          className={`${styles.activity} bg-card border border-card-border rounded-xl shadow-card px-3.5 flex flex-col`}
        >
          <span className="text-meta font-semibold text-tertiary">{t("sidebar.statChartLabel")}</span>
          {!isMobile && (
            <Suspense fallback={<div className="h-16" />}>
              <WeeklyActivityChart data={chartData} seriesName={t("sidebar.statChartValueLabel")} />
            </Suspense>
          )}
        </div>

        <div className={`${styles.stats} flex flex-col px-1.5`}>
          <span className="text-meta font-semibold text-tertiary">{t("common.today")}</span>
          {(dashboard ? stats.slice(0, 2) : stats).map(({ labelKey, value }) => (
            <div key={labelKey} className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">
                {dashboard
                  ? t(labelKey === "sidebar.statTasksDone" ? "nav.tasks" : "nav.habits")
                  : t(labelKey)}
              </span>
              <span className="tabular-nums text-sm font-semibold">
                {dashboard && labelKey === "sidebar.statTasksDone"
                  ? value + " / " + (openTasksCount + tasksDoneToday)
                  : value}
              </span>
            </div>
          ))}
        </div>
      </section>
    </aside>
  )
}
