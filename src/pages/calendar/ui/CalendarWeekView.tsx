import { useState } from "react"
import { format, isSameDay, isToday } from "date-fns"
import { selectRemindersOnDay, type Reminder } from "@/entities/reminder"
import { isGoalDueOnDay, type Goal } from "@/entities/goal"
import { isTaskOnDay, type Task as DeadlineTask } from "@/entities/task"
import { isPlanOnDay, type CalendarEntry as Plan } from "@/entities/calendar-plan"
import { buildWeekRange } from "@/shared/lib/calendarGrid"
import { formatDateKey } from "@/shared/lib/date"
import { getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { AllDayStrip, HourGrid } from "@/widgets/calendar-timeline"
import { CalendarItemPopover, type CalendarItemDraft } from "@/widgets/calendar-item-popover"

// Same calendar-timeline widget as CalendarDayView, just 7 day columns
// (buildWeekRange) instead of 1 — reaches full mechanical parity with Day
// this round: CalendarItemPopover instead of a static sidebar,
// click/drag-to-create, resize, immediate day+time reflection on drag.
// Block visuals are unchanged — only Day's own layout/interaction gap is
// closed here, not its appearance. Above the grid, AllDayStrip shows what
// has a day but no hour (untimed reminders, task and goal deadlines), same
// as Day (audit П8). No Goal create/edit anywhere in Week — only Goals' own
// page can create/edit them.
//
// On a phone (owner, 2026-11-15) the week is the short overview: all 7 days
// fit the screen (HourGrid `compact`), and tapping a day's header opens that
// day in full (`onOpenDay`). The headers are buttons on a computer too. A tap
// on a day's column creates a plan, as in Day (tap-the-column-to-open was
// tried and reverted, owner 2026-11-15).
export function CalendarWeekView({
  anchorDate,
  allPlans,
  allReminders,
  allDeadlines,
  allGoals,
  onRescheduleTaskTime,
  onResizePlan,
  onOpenDay,
  readOnly = false,
}: {
  anchorDate: Date
  allPlans: Plan[]
  allReminders: Reminder[]
  allDeadlines: DeadlineTask[]
  allGoals: Goal[]
  onRescheduleTaskTime: (taskId: string, day: Date, time: string | null) => void
  onResizePlan: (taskId: string, endTime: string) => void
  onOpenDay: (day: Date, from: DOMRect) => void
  readOnly?: boolean
}) {
  const { language, t } = useLanguage()
  const locale = getDateLocale(language)
  const [draft, setDraft] = useState<CalendarItemDraft | null>(null)

  function closeDraft() {
    setDraft(null)
  }

  const days = buildWeekRange(anchorDate)

  const hourGridColumns = days.map(day => {
    const dayKey = formatDateKey(day)
    return {
      day,
      tasks: allPlans.filter(task => isPlanOnDay(task, dayKey) && task.time),
      reminders: selectRemindersOnDay(allReminders, dayKey).filter(reminder => reminder.time),
    }
  })
  const empty = days.every(day => {
    const key = formatDateKey(day)
    return (
      !allPlans.some(plan => isPlanOnDay(plan, key)) &&
      !selectRemindersOnDay(allReminders, key).length &&
      !allDeadlines.some(task => isTaskOnDay(task, key)) &&
      !allGoals.some(goal => isGoalDueOnDay(goal, key))
    )
  })

  // Week has 7 day arrays, not Day's single one — look items up directly
  // in the full collections by id rather than a per-column array.
  function openEditPlan(taskId: string) {
    const task = allPlans.find(t => t.id === taskId)
    if (!task) return
    setDraft({ mode: "edit-plan", task })
  }

  function openEditReminder(reminderId: string) {
    const reminder = allReminders.find(r => r.id === reminderId)
    if (!reminder) return
    setDraft({ mode: "edit-reminder", reminder })
  }

  return (
    <div className="min-w-0 space-y-3">
      {empty && (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
          {t("calendar.agendaEmpty")}
        </p>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
        <div className="flex overflow-hidden border-b border-border [scrollbar-gutter:stable]">
          <div className="w-12 shrink-0" />
          <div className="flex-1 grid grid-cols-7 min-w-0">
            {days.map(day => (
              <button
                key={day.toISOString()}
                type="button"
                data-week-day={formatDateKey(day)}
                onClick={e => onOpenDay(day, e.currentTarget.getBoundingClientRect())}
                aria-label={t("calendar.openDay", { day: format(day, "EEEE d MMMM", { locale }) })}
                aria-current={isToday(day) ? "date" : undefined}
                className={`min-w-0 border-l border-border py-1 text-center transition-colors hover:bg-fill ${isSameDay(day, anchorDate) ? "bg-primary-soft" : ""}`}
              >
                <div
                  className={`tabular-nums text-caption uppercase tracking-wider font-bold ${
                    isToday(day) ? "text-primary" : "text-tertiary"
                  }`}
                >
                  {format(day, "EEE", { locale })}
                </div>
                <div
                  className={`inline-flex items-center justify-center size-7 rounded-full text-sm font-bold ${
                    isToday(day) ? "bg-primary text-primary-foreground" : ""
                  }`}
                >
                  {format(day, "d")}
                </div>
              </button>
            ))}
          </div>
        </div>

        <AllDayStrip
          days={days}
          reminders={allReminders}
          deadlines={allDeadlines}
          goals={allGoals}
          onEditReminder={openEditReminder}
          untimedPlans={{
            plans: allPlans,
            onEdit: openEditPlan,
            onReschedule: onRescheduleTaskTime,
            readOnly,
          }}
        />

        <HourGrid
          columns={hourGridColumns}
          wide
          readOnly={readOnly}
          onEditPlan={openEditPlan}
          onEditReminder={openEditReminder}
          onReschedulePlan={onRescheduleTaskTime}
          onResizePlan={onResizePlan}
          onCreateDraft={(day, startTime, endTime) => {
            setDraft({ mode: "create", day, defaultTime: startTime, defaultEndTime: endTime })
          }}
        />
      </div>
      <CalendarItemPopover draft={draft} onClose={closeDraft} confirmedSave />
    </div>
  )
}
