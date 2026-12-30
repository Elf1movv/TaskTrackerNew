import { useMemo } from "react"
import { format, parseISO } from "date-fns"
import { getGoalMonthCompletionStats, type Goal } from "@/entities/goal"
import { getHabitMonthCompletionStats, type Habit } from "@/entities/habit"
import { getTaskMonthCompletionStats, type Task } from "@/entities/task"
import { getPlanMonthCompletionStats, type CalendarPlan } from "@/entities/calendar-plan"
import { buildMonthGrid } from "@/shared/lib/calendarGrid"
import { useLocalDay } from "@/shared/lib/date"
import { getDateLocale, getWeekdayLabels, useLanguage } from "@/shared/lib/i18n"
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover"
import { ProgressRing } from "@/shared/ui/progress-ring"

// The safest, lowest-risk of the five views: no drag, no hour timeline,
// just buildMonthGrid (already shared/lib, already used by Month) reused
// 12 times. Self-contained enough to be a real widget rather than a
// page-level composition — it doesn't depend on any sibling widget, only
// on shared/lib and entity selectors, same as CalendarGrid itself.
//
// Each month card used to show a per-DAY dot ("something exists on this
// day") — replaced with one per-MONTH completion ring (tasks + habits +
// goals combined), since the dot didn't say what was done vs. just
// scheduled. The day mini-grid itself stays (still useful to jump straight
// to a specific day), just without that dot.
export function CalendarYear({
  year,
  tasks,
  plans,
  goals,
  habits,
  onSelectDay,
  onSelectMonth,
}: {
  year: Date
  tasks: Task[]
  plans: CalendarPlan[]
  goals: Goal[]
  habits: Habit[]
  onSelectDay: (day: Date) => void
  onSelectMonth?: (month: Date) => void
}) {
  const todayKey = useLocalDay()
  const today = useMemo(() => parseISO(todayKey), [todayKey])
  const months = useMemo(
    () => Array.from({ length: 12 }, (_, i) => new Date(year.getFullYear(), i, 1)),
    [year],
  )

  return (
    <div
      className={
        onSelectMonth
          ? "divide-y divide-border rounded-xl border border-card-border bg-card"
          : "grid gap-6 sm:grid-cols-2 xl:grid-cols-3"
      }
    >
      {months.map(month => (
        <YearMonthCard
          key={month.toISOString()}
          month={month}
          today={today}
          tasks={tasks}
          plans={plans}
          goals={goals}
          habits={habits}
          onSelectDay={onSelectDay}
          onSelectMonth={onSelectMonth}
        />
      ))}
    </div>
  )
}

function YearMonthCard({
  month,
  today,
  tasks,
  plans,
  goals,
  habits,
  onSelectDay,
  onSelectMonth,
}: {
  month: Date
  today: Date
  tasks: Task[]
  plans: CalendarPlan[]
  goals: Goal[]
  habits: Habit[]
  onSelectDay: (day: Date) => void
  onSelectMonth?: (month: Date) => void
}) {
  const { t, language } = useLanguage()
  const locale = getDateLocale(language)
  const days = useMemo(() => buildMonthGrid(month), [month])
  const monthLabel = format(month, "LLLL yyyy", { locale })
  const todayYear = today.getFullYear()
  const todayMonth = today.getMonth()
  const todayDay = today.getDate()

  const { done, total } = useMemo(() => {
    const taskStats = getTaskMonthCompletionStats(tasks, month)
    const planStats = getPlanMonthCompletionStats(plans, month)
    const goalStats = getGoalMonthCompletionStats(goals, month)
    const habitStats = habits.reduce(
      (acc, habit) => {
        const stats = getHabitMonthCompletionStats(habit, month, today)
        return { done: acc.done + stats.done, scheduled: acc.scheduled + stats.scheduled }
      },
      { done: 0, scheduled: 0 },
    )
    return {
      done: taskStats.done + planStats.done + goalStats.done + habitStats.done,
      total: taskStats.total + planStats.total + goalStats.total + habitStats.scheduled,
    }
  }, [tasks, plans, goals, habits, month, today])

  const percent = total === 0 ? 0 : Math.round((done / total) * 100)

  if (onSelectMonth) {
    return (
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left hover:bg-fill"
        onClick={() => onSelectMonth(month)}
      >
        <span className="font-semibold capitalize">{format(month, "LLLL", { locale })}</span>
        <span className="text-right text-xs tabular-nums text-muted-foreground">
          {total > 0 ? (
            <>
              {percent}% · {t("calendar.yearMonthSummary", { done, total })}
            </>
          ) : (
            t("calendar.yearNoEntries")
          )}
        </span>
      </button>
    )
  }

  return (
    <div className="bg-card border border-card-border rounded-xl shadow-card p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="tabular-nums text-meta font-semibold capitalize">
          {format(month, "LLLL", { locale })}
        </div>
        {total > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label={monthLabel} className="size-9 shrink-0 rounded-full">
                <ProgressRing
                  progress={percent}
                  color="var(--primary)"
                  strokeWidth={4}
                  trackColor="var(--primary-soft)"
                />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto px-3 py-2" side="top">
              <div className="text-xs font-medium capitalize mb-0.5">{monthLabel}</div>
              <div className="tabular-nums text-sm">{t("calendar.yearMonthSummary", { done, total })}</div>
            </PopoverContent>
          </Popover>
        )}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {getWeekdayLabels(language).map(label => (
          <div key={label} className="text-center text-caption font-bold text-tertiary">
            {label[0]}
          </div>
        ))}
        {days.map(({ date, isCurrentMonth }) => {
          const day = date.getDate()
          const isToday = day === todayDay && date.getMonth() === todayMonth && date.getFullYear() === todayYear
          return (
            <button
              key={date.getTime()}
              onClick={() => onSelectDay(date)}
              className={`aspect-square rounded-md text-caption font-semibold flex items-center justify-center ${
                isToday
                  ? "bg-primary text-primary-foreground"
                  : isCurrentMonth
                    ? "hover:bg-sunken text-foreground"
                    : "text-tertiary/60 hover:bg-sunken"
              }`}
            >
              {day}
            </button>
          )
        })}
      </div>
    </div>
  )
}
