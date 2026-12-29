import { useMemo, useState } from "react"
import { format, isToday } from "date-fns"
import { CalendarEntryDialog, PlanForm } from "@/features/plan-form"
import { ReminderForm } from "@/features/reminder-form"
import { DayDeadlineRow, DayGoalRow, DayReminderRow, DayPlanRow } from "@/widgets/day-detail-panel"
import { isGoalDueOnDay, type Goal } from "@/entities/goal"
import { selectRemindersOnDay, type Reminder } from "@/entities/reminder"
import { isTaskOnDay, type Task as DeadlineTask } from "@/entities/task"
import { isPlanOnDay, type CalendarEntry as Plan } from "@/entities/calendar-plan"
import { CalendarWarning, MeetingRow, onDay, useMeetings } from "@/entities/google-calendar"
import { buildAgendaRange, buildWeekRange } from "@/shared/lib/calendarGrid"
import { formatDateKey } from "@/shared/lib/date"
import { formatDay, getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"

type EditingItem = { kind: "task" | "reminder"; id: string } | null

const INITIAL_WINDOW_DAYS = 6
const LOAD_MORE_INCREMENT_DAYS = 6

// A flat, scannable list, windowed forward from `anchorDate` — starts at
// just the next INITIAL_WINDOW_DAYS days (not a fixed 30-day eager render),
// growing by LOAD_MORE_INCREMENT_DAYS each time "show more" is clicked, no
// upper cap (this is a personal single-user tracker — infinite scroll's
// extra engineering isn't proportionate, but eagerly rendering 30 days
// nobody asked to see yet was pure waste). Days with nothing scheduled are
// skipped entirely, unlike Month's grid which always shows every day.
// Habits are deliberately absent — they have their own dedicated tabs
// (Habits page, Today's habit grid), repeating them here per-day was
// noise. Reuses the exact same row components the day panel already has
// (DayPlanRow etc., exported from widgets/day-detail-panel) instead of a
// second rendering for the same three entity types.
//
// Deliberately no "+ add" here, unlike the day panel — this view's job is
// scanning what's ahead and making quick edits, not primary data entry;
// adding new items happens from Today/Tasks/Goals or the other calendar
// views. The mobile list has handles that can reach the sticky hold shelf.
export function CalendarAgendaView({
  anchorDate,
  allPlans,
  allDeadlines = [],
  allReminders,
  allGoals,
  mobileView,
  onOpenDay,
}: {
  anchorDate: Date
  allPlans: Plan[]
  allDeadlines?: DeadlineTask[]
  allReminders: Reminder[]
  allGoals: Goal[]
  mobileView?: "agenda" | "day" | "week"
  onOpenDay?: (day: Date) => void
}) {
  const { language, t } = useLanguage()
  const locale = getDateLocale(language)
  const [editing, setEditing] = useState<EditingItem>(null)
  const [visibleDays, setVisibleDays] = useState(INITIAL_WINDOW_DAYS)

  // A new anchor (browsing to a different starting point) should start
  // narrow again — an expanded window from browsing around earlier doesn't
  // mean anything once the range itself has moved. Adjusted during render
  // (React's documented pattern for this, same as TasksProvider's
  // pagination reset) rather than in a useEffect, which would cause an
  // extra render pass.
  const [prevAnchorDate, setPrevAnchorDate] = useState(anchorDate)
  if (prevAnchorDate !== anchorDate) {
    setPrevAnchorDate(anchorDate)
    setVisibleDays(INITIAL_WINDOW_DAYS)
  }

  const days = useMemo(() => {
    if (mobileView === "day") return [anchorDate]
    if (mobileView === "week") return buildWeekRange(anchorDate)
    return buildAgendaRange(anchorDate, visibleDays)
  }, [anchorDate, mobileView, visibleDays])

  const { source, events, stale } = useMeetings(days[0], days[days.length - 1])
  const groups = useMemo(() => {
    return days
      .map(day => {
        const dayKey = formatDateKey(day)
        return {
          day,
          meetings: events.map(e => onDay(e, day)).filter(e => e !== null),
          tasks: allPlans.filter(t => isPlanOnDay(t, dayKey)),
          deadlines: allDeadlines.filter(t => isTaskOnDay(t, dayKey)),
          reminders: selectRemindersOnDay(allReminders, dayKey),
          goals: allGoals.filter(g => isGoalDueOnDay(g, dayKey)),
        }
      })
      .filter(
        g =>
          mobileView === "day" ||
          mobileView === "week" ||
          g.meetings.length + g.tasks.length + g.deadlines.length + g.reminders.length + g.goals.length > 0,
      )
  }, [days, allPlans, allDeadlines, allReminders, allGoals, mobileView, events])

  if (groups.length === 0 && !mobileView && !source) {
    return (
      <div className="max-w-2xl mx-auto">
        <p className="text-sm text-muted-foreground mb-4" data-agenda-hint>
          {t("calendar.agendaHint", { count: LOAD_MORE_INCREMENT_DAYS })}
        </p>
        <div className="text-center py-16 text-muted-foreground text-sm">{t("calendar.agendaEmpty")}</div>
      </div>
    )
  }

  return (
    <div className={mobileView ? "space-y-3" : "max-w-2xl mx-auto space-y-6"} data-calendar-list={mobileView}>
      {stale && <CalendarWarning />}
      {/* What this view is (owner asked, 2026-11-08) — shown in the UI so
          nobody has to remember how Agenda works. */}
      {!mobileView && (
        <p className="text-sm text-muted-foreground" data-agenda-hint>
          {t("calendar.agendaHint", { count: LOAD_MORE_INCREMENT_DAYS })}
        </p>
      )}
      {!groups.length && <p className="p-3 text-sm text-muted-foreground">{t("calendar.agendaEmpty")}</p>}
      {groups.map(group => {
        const dayKey = formatDateKey(group.day)
        const rows = [
          ...group.meetings.map(item => ({ time: item.time, element: source
            ? <MeetingRow key={item.id} item={item} source={source} /> : null })),
          ...group.tasks.map(task => ({
            time: task.time,
            element:
              mobileView && editing?.kind === "task" && editing.id === task.id ? (
                <PlanForm
                  key={task.id}
                  plan={task}
                  confirmedSave={!mobileView}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <DayPlanRow
                  key={task.id}
                  task={task}
                  draggable={!!mobileView}
                  showDragHandle={!!mobileView}
                  showTime={!!mobileView}
                  onEdit={() => setEditing({ kind: "task", id: task.id })}
                />
              ),
          })),
          ...group.deadlines.map(task => ({
            time: null,
            element: <DayDeadlineRow key={task.id} task={task} />,
          })),
          ...group.reminders.map(reminder => ({
            time: reminder.time,
            element:
              mobileView && editing?.kind === "reminder" && editing.id === reminder.id ? (
                <ReminderForm
                  key={reminder.id}
                  confirmedSave={!mobileView}
                  reminder={reminder}
                  lockedDate={dayKey}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <DayReminderRow
                  key={reminder.id}
                  reminder={reminder}
                  onEdit={() => setEditing({ kind: "reminder", id: reminder.id })}
                />
              ),
          })),
          ...group.goals.map(goal => ({ time: null, element: <DayGoalRow key={goal.id} goal={goal} /> })),
        ]
        if (mobileView) rows.sort((a, b) => (a.time ?? "24:00").localeCompare(b.time ?? "24:00"))

        return (
          <div
            key={dayKey}
            className={`bg-card border border-card-border rounded-xl shadow-card ${mobileView ? "p-3" : "p-5"}`}
          >
            <div
              className={`flex flex-wrap items-baseline gap-2 ${rows.length === 0 && mobileView === "week" ? "" : mobileView ? "mb-2" : "mb-4"}`}
            >
              <span
                className={`tabular-nums text-meta font-semibold capitalize ${isToday(group.day) ? "text-primary" : "text-tertiary"}`}
              >
                {format(group.day, "EEEE", { locale })}
              </span>
              <span className="text-lg font-semibold">{formatDay(group.day, language)}</span>
              {isToday(group.day) && (
                <span className="h-6 px-2 rounded-md bg-primary-soft text-primary text-xs font-bold inline-flex items-center">
                  {t("common.today")}
                </span>
              )}
              {onOpenDay && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={mobileView ? "ml-auto min-h-11" : "ml-auto"}
                  aria-label={t("calendar.openDay", { day: formatDay(group.day, language) })}
                  onClick={() => onOpenDay(group.day)}
                >
                  {t("calendar.view.day")}
                </Button>
              )}
            </div>

            <div className="space-y-2.5">
              {rows.map(row => row.element)}
              {!rows.length && mobileView === "day" && (
                <p className="text-sm text-muted-foreground">{t("calendar.agendaEmpty")}</p>
              )}
            </div>
          </div>
        )
      })}

      {(!mobileView || mobileView === "agenda") && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setVisibleDays(v => v + LOAD_MORE_INCREMENT_DAYS)}
            className="h-10 px-4 rounded-md shadow-card text-sm font-semibold"
          >
            {t("calendar.agendaLoadMore", { count: LOAD_MORE_INCREMENT_DAYS })}
          </Button>
        </div>
      )}
      {!mobileView &&
        editing?.kind === "task" &&
        allPlans
          .filter(plan => plan.id === editing.id)
          .map(plan => (
            <CalendarEntryDialog
              key={plan.id}
              date={plan.date ?? formatDateKey(anchorDate)}
              entry={{ kind: "plan", record: plan }}
              onClose={() => setEditing(null)}
            />
          ))}
      {!mobileView &&
        editing?.kind === "reminder" &&
        allReminders
          .filter(reminder => reminder.id === editing.id)
          .map(reminder => (
            <CalendarEntryDialog
              key={reminder.id}
              date={reminder.date}
              entry={{ kind: "reminder", record: reminder }}
              onClose={() => setEditing(null)}
            />
          ))}
    </div>
  )
}
