import { format } from "date-fns"
import { getHabitMonthCompletionStats, type Habit } from "@/entities/habit"
import { getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { ProgressRing } from "@/shared/ui/progress-ring"

export function MonthCell({
  habit,
  month,
  today,
  onPickMonth,
}: {
  onPickMonth: (month: Date) => void
  habit: Habit
  month: Date
  today: Date
}) {
  const { t, language } = useLanguage()
  const { done, scheduled } = getHabitMonthCompletionStats(habit, month, today)
  const percent = scheduled === 0 ? 0 : Math.round((done / scheduled) * 100)
  const monthLabel = format(month, "LLLL yyyy", { locale: getDateLocale(language) })

  if (scheduled === 0) {
    return (
      <div
        aria-label={`${habit.title} ${monthLabel}`}
        className="size-full rounded-full border border-dashed"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--muted)", opacity: 0.6 }}
      />
    )
  }

  return (
    <button
      type="button"
      className="size-full rounded-full"
      onClick={() => onPickMonth(month)}
      title={t("habits.monthCellSummary", { done, scheduled })}
      aria-label={
        habit.title + " · " + t("habits.yearMonthOpen", { month: monthLabel }) + " · " + percent + "%"
      }
    >
      <ProgressRing
        progress={percent}
        color="var(--primary)"
        strokeWidth={4}
        trackColor="color-mix(in srgb, var(--primary) 18%, transparent)"
        labelClassName="text-caption font-semibold"
        labelColor="var(--foreground)"
      />
    </button>
  )
}
