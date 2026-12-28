import { Check, Pencil, Plus, Settings2 } from "lucide-react"
import {
  getStreak,
  HabitWeek,
  HabitIcon,
  hasCompletion,
  toggleHabitWithFeedback,
  useHabits,
  type Habit,
} from "@/entities/habit"
import { getHabitGroupTitle, useHabitGroups } from "@/entities/habit-group"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import type { TodayHabitView } from "../../lib/mobileTodayLayout"

export function MobileTodayHabits({
  habits,
  today,
  view,
  offline,
  onAdd,
  onEdit,
  onAddGroup,
  onManage,
}: {
  habits: Habit[]
  today: string
  view: TodayHabitView
  offline: boolean
  onAdd: (groupId: string) => void
  onEdit: (id: string) => void
  onAddGroup: () => void
  onManage: () => void
}) {
  const { t } = useLanguage()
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

          aria-label={t(marked ? "today.undoHabit" : "today.markHabit", { title: habit.title })}
          onClick={event =>
            toggleHabitWithFeedback(event.currentTarget, !marked, habit.color, true, () =>
              toggleHabit(habit.id, today),
            )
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
    return (
      <div
        key={habit.id}
        data-onboarding-habit={habit.id}
        data-today-habit={habit.id}
        className="rounded-lg border border-border p-2"
      >
        <div className="flex items-center gap-1">
          <button
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm font-bold"
            aria-pressed={marked}
            onClick={e =>
              toggleHabitWithFeedback(e.currentTarget, !marked, habit.color, true, () =>
                toggleHabit(habit.id, today),
              )
            }
          >
            <span data-habit-icon style={{ color: habit.color }}>
              <HabitIcon emoji={habit.icon} size={20} />
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{habit.title}</span>
          </button>
          {editButton(habit, "size-11 shrink-0")}
        </div>
        <HabitWeek habit={habit} today={today} />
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
      <Button variant="outline" size="sm" disabled={offline} onClick={onAddGroup}>
        <Plus size={15} />
        {t("habits.group.addBlock")}
      </Button>
      {!isLoaded && !offline ? (
        <p className="p-3 text-meta text-muted-foreground" role="status">
          {t("today.loadingHabits")}
        </p>
      ) : sections.length === 0 ? (
        <p className="p-2 text-sm text-muted-foreground">{t("habits.group.noneToday")}</p>
      ) : (
        sections.map(section => {
          const items = byGroup.get(section.id) ?? []
          if (!items.length && !section.id) return null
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
                <Button size="sm" variant="outline" disabled={offline} onClick={() => onAdd(section.id)}>
                  <Plus size={15} />
                  {t("habits.addHabit")}
                </Button>
              </h3>
              <div className="space-y-2">{items.map(view === "grid" ? tile : row)}</div>
            </section>
          )
        })
      )}
    </div>
  )
}
