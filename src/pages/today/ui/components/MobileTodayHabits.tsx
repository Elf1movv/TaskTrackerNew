import { useState } from "react"
import { Check, ChevronDown, Pencil, Settings2 } from "lucide-react"
import { getStreak, HabitIcon, hasCompletion, useHabits, type Habit } from "@/entities/habit"
import { getHabitGroupTitle, useHabitGroups } from "@/entities/habit-group"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"

export function MobileTodayHabits({
  habits,
  today,
  spotlightHabitId,
  offline,
  onEdit,
  onManage,
}: {
  habits: Habit[]
  today: string
  spotlightHabitId?: string
  offline: boolean
  onEdit: (id: string) => void
  onManage: () => void
}) {
  const { t } = useLanguage()
  const { isLoaded, toggleHabit } = useHabits()
  const { habitGroups } = useHabitGroups()
  const [showDone, setShowDone] = useState(false)
  const pending = habits.filter(habit => !hasCompletion(habit, today))
  const done = habits.filter(habit => hasCompletion(habit, today) && habit.id !== spotlightHabitId)
  const spotlightDone = habits.find(habit => habit.id === spotlightHabitId && hasCompletion(habit, today))

  function row(habit: Habit) {
    const marked = hasCompletion(habit, today)
    const group = habitGroups.find(item => item.id === habit.groupId)
    const groupTitle = group ? getHabitGroupTitle(group, t) : t("habits.withoutBlock")
    return (
      <div
        key={habit.id}
        data-today-habit={habit.id}
        data-onboarding-habit={habit.id}
        className="flex min-w-0 items-center gap-1 border-b border-border last:border-b-0"
      >
        <button
          type="button"
          className="grid min-h-11 w-11 shrink-0 place-items-center"
          aria-pressed={marked}
          disabled={offline}
          aria-label={t(marked ? "today.undoHabit" : "today.markHabit", { title: habit.title })}
          onClick={() => toggleHabit(habit.id, today)}
        >
          <span
            className={
              "grid size-5 place-items-center rounded-full border " +
              (marked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground")
            }
          >
            {marked && <Check size={13} strokeWidth={3} />}
          </span>
        </button>
        <div className="min-w-0 flex-1 py-2">
          <p
            className={
              "text-sm font-bold [overflow-wrap:anywhere] " + (marked ? "text-tertiary line-through" : "")
            }
          >
            {habit.title}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-meta text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span
                className="grid size-4 shrink-0 place-items-center rounded"
                style={{ color: habit.color }}
                aria-hidden="true"
              >
                <HabitIcon emoji={habit.icon} size={13} />
              </span>
              <span className="[overflow-wrap:anywhere]">{groupTitle}</span>
            </span>
            <span>
              · {t("habits.streakShort", { count: getStreak(habit.completedDates, habit.activeDays) })}
            </span>
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          className="size-11 shrink-0"
          disabled={offline}
          aria-label={t("today.editHabit", { title: habit.title })}
          onClick={() => onEdit(habit.id)}
        >
          <Pencil size={15} />
        </Button>
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-3 px-2 py-2">
      {!isLoaded && !offline ? (
        <p className="p-3 text-meta text-muted-foreground" role="status">
          {t("today.loadingHabits")}
        </p>
      ) : (
        <>
          {pending.length > 0 || spotlightDone ? (
            <div>
              {pending.map(row)}
              {spotlightDone && row(spotlightDone)}
            </div>
          ) : (
            <p className="p-2 text-sm text-muted-foreground">
              {t(done.length ? "today.allHabitsDone" : "habits.group.noneToday")}
            </p>
          )}
          {done.length > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                aria-expanded={showDone}
                data-today-show-done
                className="min-h-11 w-full justify-between"
                onClick={() => setShowDone(value => !value)}
              >
                {t("today.doneHabits", { count: done.length })}
                <ChevronDown size={16} className={showDone ? "rotate-180" : undefined} />
              </Button>
              {showDone && <div>{done.map(row)}</div>}
            </>
          )}
        </>
      )}
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 w-full justify-start text-muted-foreground"
        onClick={onManage}
      >
        <Settings2 size={16} />
        {t("today.manageHabits")}
      </Button>
    </div>
  )
}
