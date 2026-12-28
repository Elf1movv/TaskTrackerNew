import { useState, type MouseEvent } from "react"
import { Check, ExternalLink, GripVertical, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { Link } from "react-router"
import {
  getStreak,
  HabitWeek,
  HabitIcon,
  toggleHabitWithFeedback,
  useHabits,
  type Habit,
} from "@/entities/habit"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover"
import { useHabitRowDnd } from "../model/useHabitRowDnd"

export function DesktopHabitRow({
  habit,
  dateKey,
  future = false,
  feedback = false,
  onDropHabit,
  onEdit,
}: {
  habit: Habit
  dateKey: string
  future?: boolean
  feedback?: boolean
  onDropHabit: (draggedId: string, targetId: string) => void
  onEdit: () => void
}) {
  const { toggleHabit, deleteHabit } = useHabits()
  const { t } = useLanguage()
  const { handleRef, rowRef, isDragging, isOver } = useHabitRowDnd(habit.id, onDropHabit)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const done = habit.completedDates.includes(dateKey)
  const streak = getStreak(habit.completedDates, habit.activeDays)
  const detailsLabel = t("habits.details")
  function toggle(event: MouseEvent<HTMLButtonElement>, outline: boolean) {
    const apply = () => toggleHabit(habit.id, dateKey)
    if (feedback) toggleHabitWithFeedback(event.currentTarget, !done, habit.color, outline, apply)
    else void apply()
  }

  return (
    <div
      ref={rowRef}
      data-onboarding-habit={habit.id}
      className="flex flex-wrap min-w-0 select-none items-center rounded-md border bg-card px-1.5"
      style={{ borderColor: isOver ? "var(--primary)" : "var(--border)", opacity: isDragging ? 0.4 : 1 }}
    >
      <button
        ref={handleRef}
        type="button"
        aria-label={t("habits.dragHabit")}
        title={t("habits.dragHabit")}
        className="flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-fill active:cursor-grabbing"
      >
        <GripVertical size={14} aria-hidden />
      </button>
      <button
        type="button"
        data-habit-toggle
        disabled={future}
        aria-pressed={done}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-md px-1.5 py-1 text-left enabled:hover:bg-fill/60"
        onClick={event => toggle(event, true)}
      >
        <span
          data-habit-icon
          className="grid size-8 shrink-0 place-items-center rounded-md"
          style={{
            color: `color-mix(in srgb, ${habit.color} 60%, var(--foreground))`,
            background: `color-mix(in srgb, ${habit.color} 18%, var(--card))`,
          }}
        >
          <HabitIcon emoji={habit.icon} size={16} />
        </span>
        <span className="min-w-0">
          <span className="block text-body font-bold leading-tight [overflow-wrap:anywhere]">
            {habit.title}
          </span>
          <span data-habit-streak className="block text-xs text-muted-foreground">
            {streak > 0 ? t("habits.streakDays", { count: streak }) : t("habits.startStreak")}
          </span>
        </span>
      </button>
      {feedback && (
        <div className="order-last w-full sm:order-none sm:w-[44%]">
          <HabitWeek habit={habit} today={dateKey} />
        </div>
      )}
      <Button asChild size="icon" variant="ghost" className="size-8 text-muted-foreground">
        <Link to={`/habits/${habit.id}`} aria-label={detailsLabel} title={detailsLabel}>
          <ExternalLink size={14} aria-hidden />
        </Link>
      </Button>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="size-8 text-muted-foreground"
            aria-label={t("habits.rowActions")}
          >
            <MoreHorizontal size={16} aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="grid w-max min-w-36 gap-0.5 border-border p-1">
          <Button
            variant="ghost"
            className="justify-start"
            onClick={() => {
              setMenuOpen(false)
              onEdit()
            }}
          >
            <Pencil size={14} aria-hidden />
            {t("habits.editHabit")}
          </Button>
          <Button
            variant="ghost"
            className="justify-start text-destructive"
            onClick={() => {
              setMenuOpen(false)
              setConfirmDelete(true)
            }}
          >
            <Trash2 size={14} aria-hidden />
            {t("common.delete")}
          </Button>
        </PopoverContent>
      </Popover>
      <ConfirmAction
        title={t("habits.deleteTitle")}
        description={t("habits.deleteBody")}
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() => deleteHabit(habit.id)}
      />
      {!feedback && (
        <button
          type="button"
          data-habit-check
          disabled={future}
          aria-pressed={done}
          aria-label={t("habits.markDay", { title: habit.title, date: dateKey })}
          className="mx-1.5 grid size-8 shrink-0 place-items-center rounded-full border-2 enabled:hover:ring-2 enabled:hover:ring-ring disabled:opacity-40"
          style={{
            color: "#1c3049",
            backgroundColor: done ? habit.color : "var(--card)",
            borderColor: done ? habit.color : "var(--border-strong)",
          }}
          onClick={event => toggle(event, false)}
        >
          {done && <Check size={16} strokeWidth={2.75} aria-hidden />}
        </button>
      )}
    </div>
  )
}
