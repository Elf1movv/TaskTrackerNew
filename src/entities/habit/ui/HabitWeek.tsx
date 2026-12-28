import { addDays, parseISO } from "date-fns"
import { Check } from "lucide-react"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage, formatDay } from "@/shared/lib/i18n"
import type { Habit } from "../model/habit"
import { useHabits } from "../model/habitContext"
import { toggleHabitWithFeedback } from "./toggleHabitWithFeedback"

export function HabitWeek({ habit, today }: { habit: Habit; today: string }) {
  const { t, language } = useLanguage()
  const { toggleHabit } = useHabits()
  const end = parseISO(today)
  return (
    <div className="grid w-full min-w-0 grid-cols-7 gap-1 py-1">
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(end, i - 6),
          key = formatDateKey(date)
        const marked = habit.completedDates.includes(key)
        const scheduled = habit.activeDays.includes(date.getDay())
        const label = t("habits.markDay", { title: habit.title, date: formatDay(key, language) })
        return (
          <button
            type="button"
            key={key}
            title={label}
            aria-label={label}
            aria-pressed={marked}
            disabled={!scheduled && !marked}
            data-habit-check={key === today ? true : undefined}
            data-week-cell={key}
            className="flex min-h-11 flex-col items-center justify-center rounded-md bg-fill text-[11px] font-semibold tabular-nums hover:ring-1 disabled:opacity-40"
            style={{
              outline: key === today ? "1px solid " + habit.color : undefined,
              backgroundColor: marked ? "color-mix(in srgb, " + habit.color + " 26%,var(--card))" : undefined,
            }}
            onClick={e =>
              toggleHabitWithFeedback(e.currentTarget, !marked, habit.color, true, () =>
                toggleHabit(habit.id, key),
              )
            }
          >
            {date.toLocaleDateString(language, { weekday: "short" })}
            <span className="grid h-4 place-items-center">
              {marked ? <Check size={15} /> : scheduled ? date.getDate() : "–"}
            </span>
          </button>
        )
      })}
    </div>
  )
}
