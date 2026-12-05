import { addDays, parseISO } from "date-fns"
import { Check, Pencil, Settings2 } from "lucide-react"
import { getStreak, HabitIcon, hasCompletion, toggleHabitWithFeedback, useHabits, type Habit } from "@/entities/habit"
import { getHabitGroupTitle, useHabitGroups } from "@/entities/habit-group"
import { formatDateKey } from "@/shared/lib/date"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import type { TodayHabitView } from "../../lib/mobileTodayLayout"

export function MobileTodayHabits({
  habits,
  today,
  view,
  offline,
  onEdit,
  onManage,
}: {
  habits: Habit[]
  today: string
  view: TodayHabitView
  offline: boolean
  onEdit: (id: string) => void
  onManage: () => void
}) {
  const { language, t } = useLanguage()
  const { isLoaded, toggleHabit } = useHabits()
  const { habitGroups } = useHabitGroups()
  const byGroup = new Map<string, Habit[]>()
  const groupIds = new Set(habitGroups.map(group => group.id))
  const generalId = habitGroups.find(group => group.isGeneral)?.id ?? ""
  for (const habit of habits) {
    const key = groupIds.has(habit.groupId) ? habit.groupId : generalId
    const items = byGroup.get(key)
    if (items) items.push(habit)
    else byGroup.set(key, [habit])
  }
  const sections = habitGroups.map(group => ({ id: group.id, title: getHabitGroupTitle(group, t) }))
  if (!generalId) sections.push({ id: "", title: t("habits.withoutBlock") })
  const week =
    view === "grid"
      ? Array.from({ length: 7 }, (_, index) => {
          const day = addDays(parseISO(today), index - 6)
          const key = formatDateKey(day)
          return { key, weekday: day.getDay(), label: formatDay(key, language) }
        })
      : []

  function completionStyle(habit: Habit, marked: boolean) {
    if (!marked) return {}
    return {
      backgroundColor: `color-mix(in srgb, ${habit.color} 33%, var(--card))`,
      borderColor: habit.color,
      boxShadow: `inset 3px 0 ${habit.color}`,
    }
  }

  function check(habit: Habit, marked: boolean) {
    return (
      <span
        data-habit-check
        aria-hidden="true"
        className="grid size-5 shrink-0 place-items-center rounded-full border border-muted-foreground"
        style={
          marked ? { backgroundColor: habit.color, borderColor: habit.color, color: "#101923" } : undefined
        }
      >
        {marked && <Check size={13} strokeWidth={3} />}
      </span>
    )
  }

  function streak(habit: Habit) {
    return t("habits.streakShort", { count: getStreak(habit.completedDates, habit.activeDays) })
  }

  function editButton(habit: Habit, className: string) {
    return (
      <Button
        type="button"
        variant="ghost"
        className={className}
        disabled={offline}
        aria-label={t("today.editHabit", { title: habit.title })}
        onClick={() => onEdit(habit.id)}
      >
        <Pencil size={15} />
      </Button>
    )
  }

  function row(habit: Habit) {
    const marked = hasCompletion(habit, today)
    return (
      <div
        key={habit.id}
        data-today-habit={habit.id}
        data-onboarding-habit={habit.id}
        data-today-habit-completed={marked}
        className="flex min-w-0 items-center gap-1 rounded-md border border-transparent"
        style={completionStyle(habit, marked)}
      >
        <button
          type="button"
          className="grid min-h-11 w-11 shrink-0 place-items-center"
          aria-pressed={marked}
          disabled={offline}
          aria-label={t(marked ? "today.undoHabit" : "today.markHabit", { title: habit.title })}
          onClick={event =>
            toggleHabitWithFeedback(event.currentTarget, !marked, habit.color, false, () => toggleHabit(habit.id, today))
          }
        >
          {check(habit, marked)}
        </button>
        <div className="min-w-0 flex-1 py-2">
          <p className="text-sm font-bold [overflow-wrap:anywhere]">{habit.title}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-meta text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span
                className="grid size-4 shrink-0 place-items-center rounded"
                style={{ color: habit.color }}
                aria-hidden="true"
              >
                <HabitIcon emoji={habit.icon} size={13} />
              </span>
            </span>
            <span data-habit-streak>{streak(habit)}</span>
          </p>
        </div>
        {editButton(habit, "size-11 shrink-0")}
      </div>
    )
  }

  function tile(habit: Habit) {
    const marked = hasCompletion(habit, today)
    const history = week.map(
      day =>
        ({
          ...day,
          state: hasCompletion(habit, day.key)
            ? "done"
            : habit.activeDays.includes(day.weekday)
              ? "missed"
              : "unscheduled",
        }) as const,
    )
    return (
      <div
        key={habit.id}
        data-today-habit={habit.id}
        data-onboarding-habit={habit.id}
        data-today-habit-completed={marked}
        className="relative min-w-0 rounded-lg border border-border bg-background"
        style={completionStyle(habit, marked)}
      >
        <button
          type="button"
          className="grid h-full min-h-[122px] w-full min-w-0 grid-rows-[auto_1fr_auto_auto] gap-1.5 rounded-lg p-2 text-left"
          aria-pressed={marked}
          disabled={offline}
          aria-label={t(marked ? "today.undoHabit" : "today.markHabit", { title: habit.title })}
          aria-describedby={"today-habit-week-" + habit.id}
          onClick={event =>
            toggleHabitWithFeedback(event.currentTarget, !marked, habit.color, true, () => toggleHabit(habit.id, today))
          }
        >
          <span className="flex items-center justify-between gap-1 pr-9">
            <span
              className="grid size-7 shrink-0 place-items-center rounded-md"
              aria-hidden="true"
              style={{
                backgroundColor: marked ? habit.color : `color-mix(in srgb, ${habit.color} 27%, var(--card))`,
                color: marked ? "#101923" : "var(--foreground)",
              }}
            >
              <HabitIcon emoji={habit.icon} size={16} />
            </span>
            {check(habit, marked)}
          </span>
          <span className="text-sm font-bold leading-snug [overflow-wrap:anywhere]">{habit.title}</span>
          <span data-habit-streak className="text-meta text-foreground/80">{streak(habit)}</span>
          <span aria-hidden="true" className="grid grid-cols-7 gap-1 pb-0.5">
            {history.map(day => (
              <span
                key={day.key}
                data-today-week-mark={day.state}
                data-today-week-current={day.key === today || undefined}
                className={
                  "h-[7px] min-w-0 rounded-sm " +
                  (day.state === "unscheduled"
                    ? "border border-dashed border-muted-foreground "
                    : day.state === "missed"
                      ? "bg-muted-foreground/30 "
                      : "") +
                  (day.key === today ? "outline-1 outline-offset-1 outline-foreground/80" : "")
                }
                style={day.state === "done" ? { backgroundColor: habit.color } : undefined}
              />
            ))}
          </span>
        </button>
        <span id={"today-habit-week-" + habit.id} className="sr-only">
          {history
            .map(
              day =>
                day.label +
                ": " +
                t(`today.week.${day.key === today && day.state === "missed" ? "pending" : day.state}`),
            )
            .join(". ")}
        </span>
        {editButton(habit, "absolute right-0 top-0 size-11")}
      </div>
    )
  }

  return (
    <div data-today-habit-view={view} className="min-w-0 space-y-3 px-2 py-2">
      <Button
        type="button"
        data-today-manage-habits
        variant="ghost"
        className="min-h-11 w-full justify-start text-muted-foreground"
        onClick={onManage}
      >
        <Settings2 size={16} />
        {t("today.manageHabits")}
      </Button>
      {!isLoaded && !offline ? (
        <p className="p-3 text-meta text-muted-foreground" role="status">
          {t("today.loadingHabits")}
        </p>
      ) : habits.length === 0 ? (
        <p className="p-2 text-sm text-muted-foreground">{t("habits.group.noneToday")}</p>
      ) : (
        sections.map(section => {
          const items = byGroup.get(section.id)
          if (!items?.length) return null
          const done = items.filter(habit => hasCompletion(habit, today)).length
          return (
            <section
              key={section.id}
              data-today-habit-group={section.id || "general"}
              className="space-y-1 px-0.5"
            >
              <h3 className="flex items-center justify-between gap-2 text-meta font-bold text-muted-foreground">
                <span className="min-w-0 [overflow-wrap:anywhere]">{section.title}</span>
                <span className="shrink-0 tabular-nums">
                  {done}/{items.length}
                </span>
              </h3>
              <div className={view === "grid" ? "grid grid-cols-2 gap-2" : "space-y-1"}>
                {items.map(view === "grid" ? tile : row)}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}
