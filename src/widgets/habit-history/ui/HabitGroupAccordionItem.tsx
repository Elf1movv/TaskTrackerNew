import { useState } from "react"
import { Link } from "react-router"
import { Check, Flame, GripVertical, Plus } from "lucide-react"
import { HabitForm } from "@/features/habit-form"
import { DesktopHabitBlockHeader } from "@/features/habit-card"
import { EditHabitButton } from "@/features/edit-habit"
import { DeleteHabitButton } from "@/features/delete-habit"
import { EditHabitGroupButton } from "@/features/edit-habit-group"
import { DeleteHabitGroupButton } from "@/features/delete-habit-group"
import { HabitGroupForm } from "@/features/habit-group-form"
import { getStreak, HabitIcon, selectHabitsOnDay, useHabits, type Habit } from "@/entities/habit"
import { DesktopHabitRow, useHabitGroupDnd, useHabitRowDnd } from "@/features/habit/group-dnd"
import type { HabitGroup } from "@/entities/habit-group"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { Accordion, AccordionContent, AccordionItem } from "@/shared/ui/accordion"
import { Button } from "@/shared/ui/button"
import { getDayCellState, getDayCellStyle } from "../lib/habitCellState"
import type { HabitHistoryPeriod } from "../lib/periodColumns"
import { MonthCell } from "./MonthCell"

export function HabitGroupAccordionItem({
  group,
  habits,
  period,
  anchor,
  today,
  days,
  months,
  completed,
  total,
}: {
  group: HabitGroup
  habits: Habit[]
  period: HabitHistoryPeriod
  anchor: Date
  today: Date
  days: Date[] | null
  months: Date[] | null
  completed: number
  total: number
}) {
  const { toggleHabit } = useHabits()
  const { t } = useLanguage()
  const [isOpen, setIsOpen] = useState(true)
  const [isAdding, setIsAdding] = useState(false)
  const [isEditingGroup, setIsEditingGroup] = useState(false)
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null)
  const { ref: headerRef, isDragging, isOver, dropHabitOn } = useHabitGroupDnd(group)
  const dayList = period === "day" ? selectHabitsOnDay(habits, anchor) : null
  const dateKey = formatDateKey(anchor)
  const future = dateKey > formatDateKey(today)
  const dayCompleted = dayList?.filter(habit => habit.completedDates.includes(dateKey)).length ?? 0

  function closeHabitForm() {
    setIsAdding(false)
    setEditingHabit(null)
  }

  function editHabit(habit: Habit) {
    setIsAdding(false)
    setIsEditingGroup(false)
    setEditingHabit(habit)
  }

  const headerActions = (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={t("habits.addHabit")}
        title={t("habits.addHabit")}
        onClick={() => {
          setIsOpen(true)
          setEditingHabit(null)
          setIsEditingGroup(false)
          setIsAdding(open => !open)
        }}
      >
        <Plus size={16} aria-hidden />
      </Button>
      <EditHabitGroupButton
        onClick={() => {
          setIsOpen(true)
          closeHabitForm()
          setIsEditingGroup(open => !open)
        }}
      />
      {!group.isGeneral && <DeleteHabitGroupButton group={group} />}
    </>
  )

  return (
    <Accordion
      type="single"
      collapsible
      value={isOpen ? group.id : ""}
      onValueChange={value => setIsOpen(value === group.id)}
    >
      <AccordionItem
        value={group.id}
        data-habit-block={group.id}
        data-habit-period={period}
        className="min-w-0 rounded-xl border border-border bg-card last:border-b"
      >
        <DesktopHabitBlockHeader
          group={group}
          completed={dayList ? dayCompleted : completed}
          total={dayList ? dayList.length : total}
          headerRef={headerRef}
          isDragging={isDragging}
          isOver={isOver}
        >
          {headerActions}
        </DesktopHabitBlockHeader>

        <AccordionContent className="space-y-2 p-2">
          {isEditingGroup && <HabitGroupForm group={group} onDone={() => setIsEditingGroup(false)} />}
          {(isAdding || editingHabit) && (
            <HabitForm habit={editingHabit ?? undefined} lockedGroupId={group.id} onDone={closeHabitForm} />
          )}
          {habits.length === 0 ? (
            !isAdding && (
              <p className="px-2 py-4 text-sm text-muted-foreground">
                {t(group.isGeneral ? "habits.withoutBlockEmpty" : "habits.noHabitsYet")}
              </p>
            )
          ) : dayList ? (
            dayList.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                {dayList.map(habit => (
                  <DesktopHabitRow
                    key={habit.id}
                    habit={habit}
                    dateKey={dateKey}
                    future={future}
                    onDropHabit={dropHabitOn}
                    onEdit={() => editHabit(habit)}
                  />
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-meta text-muted-foreground">{t("habits.noneOnDay")}</p>
            )
          ) : (
            <div
              className="grid items-center gap-y-1.5"
              style={{ gridTemplateColumns: "var(--habit-columns)" }}
            >
              {habits.map(habit => (
                <HabitGridRow
                  key={habit.id}
                  habit={habit}
                  days={days}
                  months={months}
                  today={today}
                  onToggle={dateKey => toggleHabit(habit.id, dateKey)}
                  onDropHabit={dropHabitOn}
                  onEdit={() => editHabit(habit)}
                />
              ))}
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

function HabitGridRow({
  habit,
  days,
  months,
  today,
  onToggle,
  onDropHabit,
  onEdit,
}: {
  habit: Habit
  days: Date[] | null
  months: Date[] | null
  today: Date
  onToggle: (dateKey: string) => void
  onDropHabit: (draggedId: string, targetId: string) => void
  onEdit: () => void
}) {
  const { handleRef, rowRef, isDragging, isOver } = useHabitRowDnd(habit.id, onDropHabit)
  const streak = getStreak(habit.completedDates, habit.activeDays)
  const { t } = useLanguage()

  return (
    <div
      ref={rowRef}
      data-habit-matrix-row
      className={`group/row col-span-full grid min-h-12 min-w-0 grid-cols-subgrid select-none items-center rounded-md bg-card py-1 ring-1 ring-inset ${isOver ? "ring-primary" : "ring-border"}`}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <div className="grid min-w-0 grid-cols-[1.25rem_2rem_minmax(0,1fr)_auto] items-center gap-1.5 pl-1.5 pr-2">
        <button
          ref={handleRef}
          type="button"
          aria-label={t("habits.dragHabit")}
          title={t("habits.dragHabit")}
          className="grid h-8 w-5 shrink-0 cursor-grab place-items-center rounded-md text-muted-foreground hover:bg-fill active:cursor-grabbing"
        >
          <GripVertical size={14} aria-hidden />
        </button>
        <span
          className="size-8 shrink-0 rounded-md flex items-center justify-center"
          style={{
            background: `color-mix(in srgb, ${habit.color} 16%, transparent)`,
            color: habit.color,
          }}
        >
          <HabitIcon emoji={habit.icon} size={15} />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <Link
            to={`/habits/${habit.id}`}
            title={t("habits.details")}
            className="min-w-0 text-sm font-semibold leading-snug [overflow-wrap:anywhere] underline-offset-2 hover:underline"
          >
            {habit.title}
          </Link>

          <span
            className="tabular-nums flex items-center gap-1 text-xs shrink-0"
            style={{
              color:
                streak > 0
                  ? `color-mix(in srgb, ${habit.color} 80%, var(--foreground))`
                  : "var(--text-tertiary)",
              fontWeight: streak > 0 ? 700 : 600,
            }}
          >
            <Flame size={12} fill={streak > 0 ? "currentColor" : "none"} />
            {streak}
          </span>
        </div>
        <span
          data-habit-actions
          className="flex items-center gap-0.5 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:hover)]:opacity-0 [&>button]:grid [&>button]:size-6 [&>button]:place-items-center"
        >
          <EditHabitButton onClick={onEdit} />
          <DeleteHabitButton habitId={habit.id} />
        </span>
      </div>
      {days?.map(date => {
        const dateKey = formatDateKey(date)
        const state = getDayCellState(habit, date, today)
        const clickable = state === "done" || state === "pending"
        return (
          <button
            key={`${habit.id}-${dateKey}`}
            type="button"
            disabled={!clickable}
            onClick={() => clickable && onToggle(dateKey)}
            aria-label={`${habit.title} ${dateKey}`}
            aria-pressed={state === "done"}
            className="w-[calc(100%_-_3px)] min-w-0 max-w-7 aspect-square mx-auto rounded-full border flex items-center justify-center transition-colors disabled:cursor-default"
            style={getDayCellStyle(state, habit.color)}
          >
            {state === "done" && <Check size={14} className="size-[72%]" strokeWidth={2.5} aria-hidden />}
          </button>
        )
      })}
      {months?.map(month => (
        <div key={month.toISOString()} className="w-[calc(100%_-_3px)] max-w-10 aspect-square mx-auto">
          <MonthCell habit={habit} month={month} today={today} />
        </div>
      ))}
    </div>
  )
}
