import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CalendarGrid } from "@/widgets/calendar-grid"
import { DayDetailPanel } from "@/widgets/day-detail-panel"
import { CalendarItemPopover, type CalendarItemDraft } from "@/widgets/calendar-item-popover"
import type { Goal } from "@/entities/goal"
import type { Habit } from "@/entities/habit"
import type { Reminder } from "@/entities/reminder"
import type { CalendarEntry as Plan } from "@/entities/calendar-plan"
import type { Task as DeadlineTask } from "@/entities/task"
import { buildMonthGrid } from "@/shared/lib/calendarGrid"

// The original (and, until this feature, only) calendar view — extracted
// verbatim from CalendarPage.tsx's body when the page grew a view switcher,
// so month behaves exactly as it always did. Builds its own month grid
// from `anchorDate` (see shared/lib/calendarGrid.ts) instead of reading a
// pre-built one from context — every view does this now, the provider no
// longer picks a grid shape on views' behalf.
//
// Lives in pages/calendar, not widgets — it composes two sibling widgets
// (calendar-grid + day-detail-panel + calendar-item-popover), and FSD
// forbids widget-to-widget imports; a component whose whole job is
// combining several widgets belongs at the page layer, which is allowed
// to depend on widgets freely (established precedent in this project —
// see GoalReminderSwapCard).
// Plain props, not context, since CalendarProvider's context is read by
// CalendarPage.tsx itself and threaded down from there.
export function CalendarMonthView({
  anchorDate,
  selectedDay,
  selectedPlans,
  selectedReminders,
  selectedGoals,
  selectedHabits,
  allPlans,
  allDeadlines,
  selectedDeadlines,
  allReminders,
  allGoals,
  onSelectDay,
  onCloseDayPanel,
  onMovePlanToDay,
  compact = false,
  onOpenDay,
}: {
  anchorDate: Date
  selectedDay: Date | null
  selectedPlans: Plan[]
  selectedReminders: Reminder[]
  selectedGoals: Goal[]
  selectedHabits: Habit[]
  allPlans: Plan[]
  allDeadlines: DeadlineTask[]
  selectedDeadlines: DeadlineTask[]
  allReminders: Reminder[]
  allGoals: Goal[]
  onSelectDay: (day: Date, isCurrentMonth: boolean) => void
  onCloseDayPanel: () => void
  onMovePlanToDay: (taskId: string, day: Date) => void
  compact?: boolean
  onOpenDay?: (day: Date) => void
}) {
  const year = anchorDate.getFullYear()
  const month = anchorDate.getMonth()
  const monthGrid = useMemo(() => buildMonthGrid(new Date(year, month, 1)), [year, month])
  const [draft, setDraft] = useState<CalendarItemDraft | null>(null)

  function closeDraft() {
    setDraft(null)
  }

  // Clicking a task row (not the day cell itself, and not its checkbox)
  // opens the same edit popover Day/Week use, anchored at the row — one
  // click to edit, matching their muscle memory, instead of forcing a
  // detour through the day panel first.
  function openEditPlan(taskId: string) {
    const task = allPlans.find(t => t.id === taskId)
    if (!task) return
    setDraft({ mode: "edit-plan", task })
  }

  // Same one-click-to-edit shortcut as tasks above — reminder chips used
  // to have no click handler of their own and just bubbled up to the
  // day-panel selection; per the redesign mockup they now open the same
  // edit popover Day/Week already use for reminders.
  function openEditReminder(reminderId: string) {
    const reminder = allReminders.find(r => r.id === reminderId)
    if (!reminder) return
    setDraft({ mode: "edit-reminder", reminder })
  }

  return (
    // No `justify-center` — Day/Week's own convention (fill available
    // width, don't reserve empty side margins). `motion.div layout`
    // already animates the row's total width smoothly when the panel
    // mounts/unmounts; removing the grid's own fixed width just means
    // there's more of that width for it to actually claim.
    <div className="min-w-0">
      <motion.div layout={!compact} className="flex flex-col lg:flex-row gap-5 items-start w-full">
        <div className="w-full min-w-0 lg:flex-1">
          <CalendarGrid
            days={monthGrid}
            tasks={allPlans}
            deadlines={allDeadlines}
            reminders={allReminders}
            goals={allGoals}
            selectedDay={selectedDay}
            compact={compact}
            onSelectDay={onSelectDay}
            onMovePlanToDay={onMovePlanToDay}
            onEditPlan={openEditPlan}
            onEditReminder={openEditReminder}
          />
        </div>
        <AnimatePresence>
          {selectedDay && (
            // No per-day `key` on purpose — switching between two already-
            // open days should just swap content, not replay the
            // enter/exit animation; that's reserved for null <-> a day.
            <motion.div
              initial={{ opacity: 0, x: compact ? 0 : 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: compact ? 0 : 12 }}
              transition={{ duration: compact ? 0.12 : 0.2 }}
              className="w-full lg:w-[260px] shrink-0"
            >
              <DayDetailPanel
                day={selectedDay}
                tasks={selectedPlans}
                deadlines={selectedDeadlines}
                reminders={selectedReminders}
                goals={selectedGoals}
                habits={selectedHabits}
                onClose={onCloseDayPanel}
                onOpenDay={onOpenDay}
                compact={compact}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <CalendarItemPopover draft={draft} onClose={closeDraft} />
    </div>
  )
}
