import { Fragment, useCallback, useState } from "react"
import { useNavigate } from "react-router"
import { Check, Flame, Plus } from "lucide-react"
import { HabitForm } from "@/features/habit-form"
import { DesktopHabitBlockHeader } from "@/features/habit-card"
import { EditHabitButton } from "@/features/edit-habit"
import { DeleteHabitButton } from "@/features/delete-habit"
import { EditHabitGroupButton } from "@/features/edit-habit-group"
import { DeleteHabitGroupButton } from "@/features/delete-habit-group"
import { HabitGroupForm } from "@/features/habit-group-form"
import { getStreak, HabitIcon, selectHabitsOnDay, useHabits, type Habit } from "@/entities/habit"
import { DesktopHabitRow, HABIT_MOVE_TYPE, useHabitGroupDnd } from "@/features/habit/group-dnd"
import { getHabitGroupIcon, getHabitGroupTitle, type HabitGroup } from "@/entities/habit-group"
import { useDragItem, useDropTarget } from "@/shared/lib/dnd"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/shared/ui/accordion"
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
          if (dayList) setIsEditingGroup(false)
          setIsAdding(open => !open)
        }}
      >
        <Plus size={16} aria-hidden />
      </Button>
      <EditHabitGroupButton
        onClick={() => {
          setIsOpen(true)
          if (dayList) closeHabitForm()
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
        className={dayList ? "rounded-xl border border-border bg-card last:border-b" : undefined}
      >
        {dayList && !group.isGeneral ? (
          <DesktopHabitBlockHeader
            group={group}
            completed={dayCompleted}
            total={dayList.length}
            headerRef={headerRef}
            isDragging={isDragging}
            isOver={isOver}
          >
            {headerActions}
          </DesktopHabitBlockHeader>
        ) : (
          <div
            ref={headerRef}
            className={
              "flex items-center gap-1 rounded-lg bg-sunken px-2.5 cursor-grab active:cursor-grabbing " +
              (isOver ? "ring-1 ring-primary" : "")
            }
            style={{ opacity: isDragging ? 0.4 : 1 }}
          >
            <div className="min-w-0 flex-1">
              <AccordionTrigger className="items-center gap-1.5 py-2 hover:no-underline">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                    <HabitIcon emoji={getHabitGroupIcon(group)} size={15} />
                  </span>
                  <span className="font-bold [overflow-wrap:anywhere]">{getHabitGroupTitle(group, t)}</span>
                </span>
              </AccordionTrigger>
            </div>
            <span
              data-habit-block-summary
              className="shrink-0 px-1 text-xs tabular-nums text-muted-foreground"
            >
              {t(
                "habits.historyCount",
                dayList ? { completed: dayCompleted, total: dayList.length } : { completed, total },
              )}
            </span>
            {headerActions}
          </div>
        )}

        <AccordionContent className={dayList ? "space-y-2 p-2" : "space-y-2 py-2"}>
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
                    onEdit={() => {
                      setIsAdding(false)
                      setIsEditingGroup(false)
                      setEditingHabit(habit)
                    }}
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
                  onDropHabit={draggedId => dropHabitOn(draggedId, habit.id)}
                  onEdit={() => {
                    setIsAdding(false)
                    setEditingHabit(habit)
                  }}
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
  onDropHabit: (draggedId: string) => void
  onEdit: () => void
}) {
  const { ref: dragRef, isDragging } = useDragItem<HTMLDivElement>({ type: HABIT_MOVE_TYPE, id: habit.id })
  const { ref: dropRef, isOver } = useDropTarget<HTMLDivElement>({
    type: HABIT_MOVE_TYPE,
    onDrop: onDropHabit,
  })
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      dragRef(node)
      dropRef(node)
    },
    [dragRef, dropRef],
  )

  const streak = getStreak(habit.completedDates, habit.activeDays)
  const navigate = useNavigate()

  return (
    <Fragment>
      <div
        ref={ref}
        className={`flex items-center gap-2.5 pr-2 group/row rounded-lg cursor-grab active:cursor-grabbing select-none ${
          isOver ? "bg-accent" : ""
        }`}
        style={{ opacity: isDragging ? 0.4 : 1 }}
      >
        <span
          className="size-8 shrink-0 rounded-md flex items-center justify-center"
          style={{
            background: `color-mix(in srgb, ${habit.color} 16%, transparent)`,
            color: habit.color,
          }}
        >
          <HabitIcon emoji={habit.icon} size={15} />
        </span>
        {/* Two lines before the ellipsis, full name on hover: in the narrow
            name column on a phone one line cut most names to a word or two
            (owner report, 2026-11-12). */}
        {/* A button since 2026-11-16: opens the habit screen. */}
        <button
          type="button"
          title={habit.title}
          onClick={() => navigate(`/habits/${habit.id}`)}
          className="text-sm font-semibold leading-tight line-clamp-2 break-words min-w-0 flex-1 text-left hover:underline underline-offset-2 cursor-pointer"
        >
          {habit.title}
        </button>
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
        <span className="hidden group-hover/row:flex items-center shrink-0">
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
            className="w-[calc(100%_-_2px)] max-w-7 aspect-square mx-auto rounded-full border flex items-center justify-center transition-colors disabled:cursor-default"
            style={getDayCellStyle(state, habit.color)}
          >
            {state === "done" && <Check size={14} className="max-w-[72%]" strokeWidth={2.5} aria-hidden />}
          </button>
        )
      })}
      {months?.map(month => (
        <div key={month.toISOString()} className="w-full max-w-10 aspect-square mx-auto">
          <MonthCell habit={habit} month={month} today={today} />
        </div>
      ))}
    </Fragment>
  )
}
