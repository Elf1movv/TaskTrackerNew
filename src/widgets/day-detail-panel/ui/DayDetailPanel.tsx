import { useId, useState, type ReactNode } from "react"
import { format } from "date-fns"
import { ChevronDown, Plus, X } from "lucide-react"
import { CalendarEntryDialog, PlanForm } from "@/features/plan-form"
import { ReminderForm } from "@/features/reminder-form"
import { type Goal } from "@/entities/goal"
import type { Task as DeadlineTask } from "@/entities/task"
import { type Habit } from "@/entities/habit"
import { type Reminder } from "@/entities/reminder"
import type { CalendarEntry as Task } from "@/entities/calendar-plan"
import { formatDateKey } from "@/shared/lib/date"
import { formatDay, getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { DayDeadlineRow, DayGoalRow, DayHabitRow, DayReminderRow, DayPlanRow } from "./components"

export function DayDetailPanel({
  day,
  tasks,
  deadlines = [],
  reminders,
  goals,
  habits,
  onClose,
  onOpenDay,
  compact = false,
}: {
  day: Date
  tasks: Task[]
  // Real tasks whose deadline is this day — shown read-only under the
  // plans, and only when there are any, to keep the panel short.
  deadlines?: DeadlineTask[]
  reminders: Reminder[]
  goals: Goal[]
  habits: Habit[]
  onClose: () => void
  onOpenDay?: (day: Date) => void
  compact?: boolean
}) {
  const [isAddingTask, setIsAddingTask] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [isAddingReminder, setIsAddingReminder] = useState(false)
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null)
  const { language, t } = useLanguage()
  const locale = getDateLocale(language)
  const dueDate = formatDateKey(day)
  const editedPlan = tasks.find(task => task.id === editingTaskId)
  const editedReminder = reminders.find(reminder => reminder.id === editingReminderId)

  return (
    <div
      className={`bg-card border border-card-border rounded-xl shadow-card min-w-0 ${compact ? "p-3" : "p-5"}`}
    >
      <div className="flex items-start justify-between gap-2 mb-5">
        <div>
          <div className="tabular-nums text-meta font-semibold text-tertiary mb-1">
            {format(day, "EEEE", { locale })}
          </div>
          <div
            className={`font-[family-name:var(--font-display)] font-bold ${compact ? "text-lg" : "text-2xl"}`}
          >
            {formatDay(day, language)}
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="rounded-md text-muted-foreground hover:text-foreground hover:bg-fill shrink-0"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={16} />
        </Button>
      </div>
      {onOpenDay && (
        <Button type="button" variant="outline" className="mb-3 min-h-11" onClick={() => onOpenDay(day)}>
          {t("calendar.view.day")}
        </Button>
      )}

      <DaySection
        compact={compact}
        section="plans"
        title={t("plans.title")}
        count={tasks.length}
        action={
          <Button
            size="icon"
            variant="ghost"
            className="rounded-lg h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-fill"
            onClick={() => {
              setEditingTaskId(null)
              if (!compact) setIsAddingReminder(false)
              setIsAddingTask(v => !v)
            }}
            aria-label="Add plan"
          >
            <Plus size={14} />
          </Button>
        }
      >
        {compact && (
          <InlineDayForm open={isAddingTask}>
            <PlanForm defaultDate={dueDate} onDone={() => setIsAddingTask(false)} />
          </InlineDayForm>
        )}
        {tasks.length > 0 ? (
          <div className="space-y-3 mb-6">
            {tasks.map(task =>
              compact && editingTaskId === task.id ? (
                <PlanForm
                  key={task.id}
                  plan={task}
                  confirmedSave={!compact}
                  onDone={() => setEditingTaskId(null)}
                />
              ) : (
                <DayPlanRow
                  key={task.id}
                  task={task}
                  showDragHandle={compact}
                  onEdit={() => {
                    setIsAddingTask(false)
                    setEditingTaskId(task.id)
                  }}
                />
              ),
            )}
          </div>
        ) : (
          !isAddingTask && (
            <div className="text-sm text-muted-foreground text-center py-6 mb-2">
              {t("calendar.noTasksScheduled")}
            </div>
          )
        )}
      </DaySection>
      {deadlines.length > 0 && (
        <DaySection
          compact={compact}
          section="deadlines"
          title={t("calendar.deadlines")}
          count={deadlines.length}
        >
          <div className="space-y-3 mb-6">
            {deadlines.map(task => (
              <DayDeadlineRow key={task.id} task={task} />
            ))}
          </div>
        </DaySection>
      )}

      <DaySection
        compact={compact}
        section="reminders"
        title={t("reminderSummary.title")}
        count={reminders.length}
        action={
          <Button
            size="icon"
            variant="ghost"
            className="rounded-lg h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-fill"
            onClick={() => {
              setEditingReminderId(null)
              if (!compact) setIsAddingTask(false)
              setIsAddingReminder(v => !v)
            }}
            aria-label="Add reminder"
          >
            <Plus size={14} />
          </Button>
        }
      >
        {compact && (
          <InlineDayForm open={isAddingReminder}>
            <ReminderForm lockedDate={dueDate} onDone={() => setIsAddingReminder(false)} />
          </InlineDayForm>
        )}
        {reminders.length > 0 ? (
          <div className="space-y-3 mb-6">
            {reminders.map(reminder =>
              compact && editingReminderId === reminder.id ? (
                <ReminderForm
                  key={reminder.id}
                  confirmedSave={!compact}
                  reminder={reminder}
                  lockedDate={dueDate}
                  onDone={() => setEditingReminderId(null)}
                />
              ) : (
                <DayReminderRow
                  key={reminder.id}
                  reminder={reminder}
                  onEdit={() => {
                    setIsAddingReminder(false)
                    setEditingReminderId(reminder.id)
                  }}
                />
              ),
            )}
          </div>
        ) : (
          !isAddingReminder && (
            <div className="text-sm text-muted-foreground text-center py-6 mb-2">
              {t("reminders.noRemindersYet")}
            </div>
          )
        )}
      </DaySection>
      <DaySection compact={compact} section="goals" title={t("nav.goals")} count={goals.length}>
        {goals.length > 0 ? (
          <div className="space-y-3 mb-6">
            {goals.map(goal => (
              <DayGoalRow key={goal.id} goal={goal} />
            ))}
          </div>
        ) : (
          <div className="text-sm text-muted-foreground text-center py-6 mb-2">
            {t("calendar.noGoalsScheduled")}
          </div>
        )}
      </DaySection>
      {compact ? (
        <DayHabits key={dueDate} habits={habits} />
      ) : (
        <DaySection compact={false} section="habits" title={t("nav.habits")} count={habits.length}>
          <HabitRows habits={habits} />
        </DaySection>
      )}
      {!compact && (isAddingTask || isAddingReminder) && (
        <CalendarEntryDialog
          date={dueDate}
          initialKind={isAddingReminder ? "reminder" : "plan"}
          onClose={() => {
            setIsAddingTask(false)
            setIsAddingReminder(false)
          }}
        />
      )}
      {!compact && editedPlan && (
        <CalendarEntryDialog
          date={dueDate}
          entry={{ kind: "plan", record: editedPlan }}
          onClose={() => setEditingTaskId(null)}
        />
      )}
      {!compact && editedReminder && (
        <CalendarEntryDialog
          date={dueDate}
          entry={{ kind: "reminder", record: editedReminder }}
          onClose={() => setEditingReminderId(null)}
        />
      )}
    </div>
  )
}

function DaySection({
  title,
  section,
  count,
  compact,
  action,
  children,
}: {
  title: string
  section: string
  count: number
  compact: boolean
  action?: ReactNode
  children: ReactNode
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null)
  const contentId = useId()
  if (compact) {
    return (
      <>
        <div className={section === "deadlines" ? "mb-2.5" : "flex h-6 items-center justify-between mb-2.5"}>
          <span className="tabular-nums text-meta font-semibold text-tertiary">{title}</span>
          {action}
        </div>
        {children}
      </>
    )
  }
  return (
    <section className="border-t border-border" data-calendar-day-section={section}>
      <div className="flex min-h-10 items-center gap-1">
        <button
          type="button"
          aria-expanded={expanded === true}
          aria-controls={contentId}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left text-sm font-semibold hover:bg-fill"
          onClick={() => setExpanded(open => !open)}
        >
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={expanded ? "shrink-0 rotate-180" : "shrink-0"}
          />
          <span className="min-w-0 flex-1">{title}</span>
          <span className="rounded-md bg-fill px-1.5 text-meta text-muted-foreground tabular-nums">
            {count}
          </span>
        </button>
        {action}
      </div>
      <div id={contentId} hidden={!expanded}>
        {expanded !== null && children}
      </div>
    </section>
  )
}

function InlineDayForm({ open, children }: { open: boolean; children: ReactNode }) {
  return open ? (
    <div
      data-calendar-inline-form
      className="mb-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-150"
    >
      {children}
    </div>
  ) : null
}

function DayHabits({ habits }: { habits: Habit[] }) {
  const [expanded, setExpanded] = useState(false)
  const { t } = useLanguage()

  return (
    <section>
      <button
        type="button"
        aria-expanded={expanded}
        data-calendar-habits-toggle
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm font-semibold hover:bg-fill"
        onClick={() => setExpanded(open => !open)}
      >
        {t("nav.habits")}
        <span className="tabular-nums text-muted-foreground">{habits.length}</span>
        <ChevronDown size={16} aria-hidden="true" className={`ml-auto ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && <HabitRows habits={habits} />}
    </section>
  )
}

function HabitRows({ habits }: { habits: Habit[] }) {
  const { t } = useLanguage()
  return (
    <div className="space-y-3" data-calendar-habits-list>
      {habits.length > 0 ? (
        habits.map(habit => <DayHabitRow key={habit.id} habit={habit} />)
      ) : (
        <div className="py-2 text-sm text-muted-foreground sm:py-6 sm:text-center">
          {t("calendar.noHabitsScheduled")}
        </div>
      )}
    </div>
  )
}
