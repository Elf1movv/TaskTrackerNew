import { CalendarMeetings } from "@/entities/google-calendar"
import { useState } from "react"
import { format, isSameDay, isValid, parseISO } from "date-fns"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { isPlanOnDay } from "@/entities/calendar-plan"
import { isGoalDueOnDay } from "@/entities/goal"
import { selectHabitsOnDay } from "@/entities/habit"
import { selectRemindersOnDay } from "@/entities/reminder"
import { isTaskOnDay, type Task } from "@/entities/task"
import { PlanShelf } from "@/widgets/calendar-timeline"
import { CalendarYear } from "@/widgets/calendar-year"
import { buildWeekRange } from "@/shared/lib/calendarGrid"
import { formatDateKey } from "@/shared/lib/date"
import { formatDay, getDateLocale, useLanguage, type TranslationKey } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { useCalendarContext, type CalendarView } from "../connectors"
import { CalendarAgendaView } from "./CalendarAgendaView"
import { CalendarDayView } from "./CalendarDayView"
import { CalendarMonthView } from "./CalendarMonthView"

export function CalendarMobileView({
  views,
  periodTitle,
  tasks,
}: {
  views: readonly CalendarView[]
  periodTitle: string
  tasks: Task[]
}) {
  const {
    view,
    setView,
    anchorDate,
    goToDate,
    goToPrev,
    goToNext,
    goToToday,
    allPlans,
    allDeadlines,
    allReminders,
    allGoals,
    allHabits,
    movePlanToDay,
    reschedulePlanTime,
  } = useCalendarContext()
  const { language, t } = useLanguage()
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [dateInput, setDateInput] = useState("")
  const [monthPanelClosedOn, setMonthPanelClosedOn] = useState<string | null>(null)
  const dateKey = formatDateKey(anchorDate)
  const locale = getDateLocale(language)
  const monthPanelOpen = monthPanelClosedOn !== dateKey
  const entries = { allPlans, allReminders, allDeadlines, allGoals }

  function chooseDate(day: Date) {
    goToDate(day)
    setMonthPanelClosedOn(null)
  }

  function openView(day: Date, nextView: CalendarView) {
    chooseDate(day)
    setView(nextView)
  }

  return (
    <div className="space-y-3 px-2.5 py-3" data-calendar-mobile>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-page-sm">{t("nav.calendar")}</h1>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          onClick={() => {
            goToToday()
            setView("day")
            setMonthPanelClosedOn(null)
          }}
        >
          {t("common.today")}
        </Button>
      </div>
      <div className="grid grid-cols-5 gap-px rounded-lg bg-fill p-0.5">
        {views.map(nextView => (
          <button
            type="button"
            key={nextView}
            className={`min-h-11 min-w-0 rounded-md px-0.5 text-[11px] font-semibold min-[375px]:text-xs ${
              view === nextView ? "bg-seg text-foreground shadow-card" : "text-muted-foreground"
            }`}
            aria-pressed={view === nextView}
            data-calendar-mode-button={nextView}
            onClick={() => setView(nextView)}
          >
            {t(`calendar.view.${nextView}` as TranslationKey)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center border-y border-border">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-11"
          aria-label={t("calendar.previousPeriod")}
          onClick={goToPrev}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 min-w-0 whitespace-normal px-1 text-center"
          aria-label={t("calendar.chooseDate")}
          onClick={() => {
            setDateInput(dateKey)
            setDatePickerOpen(true)
          }}
        >
          {periodTitle}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-11"
          aria-label={t("calendar.nextPeriod")}
          onClick={goToNext}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
      {/* Keep the hold drop target reachable while a plan is dragged from the hour grid. */}
      <div className="sticky top-[60px] z-20 bg-background py-1">
        <PlanShelf compact anchorDate={dateKey} onReschedule={reschedulePlanTime} />
      </div>

      {(view === "month" || view === "year") && <CalendarMeetings view={view} anchor={anchorDate} />}
      {/* One keyed panel owns both the active view and its collapsible hour scale. */}
      <section key={view} data-calendar-panel={view} className="min-w-0 space-y-3">
        {view === "day" && (
          <div className="grid grid-cols-7 gap-px" data-calendar-day-strip>
            {buildWeekRange(anchorDate).map(day => {
              const selected = isSameDay(day, anchorDate)
              return (
                <button
                  type="button"
                  key={formatDateKey(day)}
                  className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-md tabular-nums ${
                    selected ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"
                  }`}
                  aria-pressed={selected}
                  aria-label={format(day, "EEEE d MMMM", { locale })}
                  onClick={() => chooseDate(day)}
                >
                  <span className="text-caption">{format(day, "EEEEEE", { locale })}</span>
                  <span className="text-sm font-bold">{format(day, "d")}</span>
                </button>
              )
            })}
          </div>
        )}
        {(view === "day" || view === "week" || view === "agenda") && (
          <CalendarAgendaView
            anchorDate={anchorDate}
            {...entries}
            mobileView={view}
            onOpenDay={view === "day" ? undefined : day => openView(day, "day")}
          />
        )}
        {view === "month" && (
          <CalendarMonthView
            compact
            anchorDate={anchorDate}
            selectedDay={monthPanelOpen ? anchorDate : null}
            selectedPlans={allPlans.filter(plan => isPlanOnDay(plan, dateKey))}
            selectedDeadlines={allDeadlines.filter(task => isTaskOnDay(task, dateKey))}
            selectedReminders={selectRemindersOnDay(allReminders, dateKey)}
            selectedGoals={allGoals.filter(goal => isGoalDueOnDay(goal, dateKey))}
            selectedHabits={selectHabitsOnDay(allHabits, anchorDate)}
            {...entries}
            onSelectDay={chooseDate}
            onCloseDayPanel={() => setMonthPanelClosedOn(dateKey)}
            onMovePlanToDay={movePlanToDay}
            onOpenDay={day => openView(day, "day")}
          />
        )}
        {view === "year" && (
          <CalendarYear
            year={anchorDate}
            tasks={tasks}
            plans={allPlans}
            goals={allGoals}
            habits={allHabits}
            onSelectDay={day => openView(day, "day")}
            onSelectMonth={month => openView(month, "month")}
          />
        )}
        <MobileHourScale />
      </section>
      <Dialog open={datePickerOpen} onOpenChange={setDatePickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("calendar.chooseDate")}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={event => {
              event.preventDefault()
              const next = parseISO(dateInput)
              if (!isValid(next)) return
              chooseDate(next)
              setDatePickerOpen(false)
            }}
          >
            <Input
              required
              type="date"
              aria-label={t("calendar.chooseDate")}
              value={dateInput}
              onChange={event => setDateInput(event.target.value)}
            />
            <Button type="submit" className="w-full">
              {t("calendar.chooseDate")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function MobileHourScale() {
  const { anchorDate, allPlans, allReminders, allDeadlines, allGoals, reschedulePlanTime, resizePlan } =
    useCalendarContext()
  const { language, t } = useLanguage()
  const [expanded, setExpanded] = useState(false)
  const dateKey = formatDateKey(anchorDate)

  return (
    <section className="space-y-2 border-t border-border pt-2" data-calendar-hour-scale>
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-fill"
        aria-expanded={expanded}
        onClick={() => setExpanded(open => !open)}
      >
        <span className="font-semibold">{t("calendar.hourScale")}</span>
        <span className="text-xs text-muted-foreground">{formatDay(anchorDate, language)}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`ml-auto shrink-0 ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      {expanded && (
        <CalendarDayView
          key={dateKey}
          timelineOnly
          anchorDate={anchorDate}
          allPlans={allPlans}
          allReminders={allReminders}
          allDeadlines={allDeadlines}
          allGoals={allGoals}
          onRescheduleTaskTime={reschedulePlanTime}
          onResizePlan={resizePlan}
        />
      )}
    </section>
  )
}
