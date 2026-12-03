import { useTasks } from "@/entities/task"
import { PlanShelf } from "@/widgets/calendar-timeline"
import { useEffect, useState } from "react"
import { format, isSameDay, isSameMonth, isSameWeek, isValid, parseISO } from "date-fns"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useSearchParams } from "react-router"
import { buildWeekRange } from "@/shared/lib/calendarGrid"
import { formatDateKey } from "@/shared/lib/date"
import {
  capitalizeFirst,
  formatDay,
  formatDayRange,
  getDateLocale,
  useLanguage,
  type Language,
  type TranslationKey,
} from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { Skeleton } from "@/shared/ui/skeleton"
import { useDesktopCalendarAvailability } from "../lib/useDesktopCalendarAvailability"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { CalendarYear } from "@/widgets/calendar-year"
import { CalendarProvider, useCalendarContext, type CalendarView } from "../connectors"
import { CalendarAgendaView } from "./CalendarAgendaView"
import { CalendarDayView } from "./CalendarDayView"
import { CalendarMonthView } from "./CalendarMonthView"
import { CalendarWeekView } from "./CalendarWeekView"
import { CalendarMobileView } from "./CalendarMobileView"

// All five views from the plan are now built. Kept in this exact
// declaration order (matches TickTick's own tab order) for both the
// switcher UI and validating an incoming `?view=` URL param.
const BUILT_VIEWS: CalendarView[] = ["agenda", "day", "week", "month", "year"]

// Whether the "Today" button should read as "Today" (already there) or
// "Back to today" (browsed away) — Agenda is always "current" (its window
// starts at anchorDate, "today" just resets that window rather than
// landing inside a fixed range). Extend the switch per-view
// (isSameDay/isSameWeek/isSameYear) as each one gets built.
function isViewingCurrentPeriod(view: CalendarView, anchorDate: Date): boolean {
  if (view === "month") return isSameMonth(anchorDate, new Date())
  if (view === "day") return isSameDay(anchorDate, new Date())
  if (view === "week") return isSameWeek(anchorDate, new Date(), { weekStartsOn: 1 })
  if (view === "year") return anchorDate.getFullYear() === new Date().getFullYear()
  return true
}

function formatPeriodTitle(view: CalendarView, anchorDate: Date, language: Language): string {
  const locale = getDateLocale(language)
  switch (view) {
    case "month":
      return capitalizeFirst(format(anchorDate, "LLLL yyyy", { locale }))
    case "year":
      return format(anchorDate, "yyyy", { locale })
    case "day":
      return `${capitalizeFirst(format(anchorDate, "EEEE", { locale }))}, ${formatDay(anchorDate, language)}`
    // Agenda's own visible window is dynamic now (starts at 6 days, grows
    // via its own "show more" state) — no fixed end date to show here
    // (see CalendarAgendaView.tsx), so this just shows the starting date,
    // same as the "day"/default case below.
    case "week": {
      const range = buildWeekRange(anchorDate)
      return formatDayRange(range[0], range[range.length - 1], language)
    }
    default:
      return formatDay(anchorDate, language)
  }
}

function CalendarPageContent({ mobile }: { mobile: boolean }) {
  const { tasks: canonicalTasks } = useTasks()
  const {
    view,
    setView,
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
    allHabits,
    selectDay,
    goToPrev,
    goToNext,
    goToToday,
    goToDate,
    movePlanToDay,
    reschedulePlanTime,
    resizePlan,
  } = useCalendarContext()
  const { language, t } = useLanguage()
  const [, setSearchParams] = useSearchParams()
  const reduceMotion = useReducedMotion()
  const { offline, loading, unavailable, partialFailure, retrying, retry } =
    useDesktopCalendarAvailability(!mobile)
  // Where the Day view grows from after a tap on a day in Week (percent of
  // the page width); null — an ordinary switch, a soft fade.
  const [zoomFromX, setZoomFromX] = useState<number | null>(null)

  // Continuously reflects the current view+anchor into the URL (not
  // selectedDay — that's the month view's own day-panel concern, not part
  // of "where in the calendar am I browsing"). `replace`, not push: prev/
  // next clicking would otherwise spam browser history into uselessness.
  useEffect(() => {
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev)
        next.set("view", view)
        next.set("date", formatDateKey(anchorDate))
        return next
      },
      { replace: true },
    )
  }, [view, anchorDate, setSearchParams])

  function handleSelectDay(day: Date, isCurrentMonth: boolean) {
    if (!isCurrentMonth) goToDate(day)
    selectDay(day)
  }

  function openDay(day: Date) {
    setZoomFromX(null)
    goToDate(day)
    setView("day")
  }

  function movePeriod(move: () => void) {
    if (view === "month") selectDay(null)
    move()
  }

  if (mobile) {
    return (
      <CalendarMobileView
        views={BUILT_VIEWS}
        periodTitle={formatPeriodTitle(view, anchorDate, language)}
        tasks={canonicalTasks}
      />
    )
  }

  return (
    <div className="px-6 pb-6" data-calendar-desktop>
      <PlanShelf
        anchorDate={formatDateKey(anchorDate)}
        onReschedule={reschedulePlanTime}
        readOnly={offline || loading || unavailable}
        showHold={!loading && !unavailable}
        renderHeader={newPlan => (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2" data-calendar-toolbar>
              <div
                className="flex gap-0.5 rounded-lg bg-fill p-0.5"
                role="group"
                aria-label={t("nav.calendar")}
              >
                {BUILT_VIEWS.map(nextView => (
                  <button
                    key={nextView}
                    type="button"
                    aria-pressed={view === nextView}
                    data-calendar-mode-button={nextView}
                    onClick={() => {
                      setZoomFromX(null)
                      setView(nextView)
                    }}
                    className={`h-8 rounded-lg px-2.5 text-xs transition-colors lg:px-3 ${
                      view === nextView
                        ? "bg-seg font-bold text-foreground shadow-card"
                        : "font-medium text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t(`calendar.view.${nextView}` as TranslationKey)}
                  </button>
                ))}
              </div>
              {newPlan}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CalendarDateTitle
                title={formatPeriodTitle(view, anchorDate, language)}
                date={anchorDate}
                onSelect={day => {
                  goToDate(day)
                  if (view === "month") selectDay(day)
                }}
              />
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("calendar.previousPeriod")}
                  onClick={() => movePeriod(goToPrev)}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={goToToday}>
                  {isViewingCurrentPeriod(view, anchorDate) ? t("common.today") : t("calendar.backToToday")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("calendar.nextPeriod")}
                  onClick={() => movePeriod(goToNext)}
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </>
        )}
      />

      {loading && (
        <div
          role="status"
          aria-busy="true"
          data-calendar-loading
          className="grid min-h-72 grid-cols-7 gap-3 rounded-xl border border-border bg-card p-4"
        >
          <span className="sr-only">{t("calendar.loading")}</span>
          {[2, 5, 3, 1, 4, 2, 5].map((row, index) => (
            <Skeleton key={index} className="h-9" style={{ marginTop: row * 28 }} />
          ))}
        </div>
      )}
      {unavailable && (
        <div role="status" className="rounded-xl border border-border bg-card p-4">
          <h2>{t("calendar.unavailable")}</h2>
          {offline && <p className="mt-1 text-sm text-muted-foreground">{t("calendar.noSavedCopy")}</p>}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={retrying}
            onClick={() => void retry()}
          >
            {t("offline.retry")}
          </Button>
        </div>
      )}
      {partialFailure && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2"
        >
          <p className="text-sm text-muted-foreground">{t("calendar.partialFailure")}</p>
          <Button type="button" variant="outline" size="sm" disabled={retrying} onClick={() => void retry()}>
            {t("offline.retry")}
          </Button>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {!loading && !unavailable && (
          <motion.div
            key={view}
            style={zoomFromX !== null ? { transformOrigin: `${zoomFromX}% 35%` } : undefined}
            initial={
              reduceMotion
                ? { opacity: 0 }
                : zoomFromX !== null && view === "day"
                  ? { opacity: 0, scale: 0.3 }
                  : { opacity: 0, scale: 0.97 }
            }
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={
              zoomFromX !== null && view === "day"
                ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.18 }
            }
          >
            {view === "month" && (
              <CalendarMonthView
                anchorDate={anchorDate}
                selectedDay={selectedDay}
                selectedPlans={selectedPlans}
                selectedReminders={selectedReminders}
                selectedGoals={selectedGoals}
                selectedHabits={selectedHabits}
                allPlans={allPlans}
                allDeadlines={allDeadlines}
                selectedDeadlines={selectedDeadlines}
                allReminders={allReminders}
                allGoals={allGoals}
                onSelectDay={handleSelectDay}
                onCloseDayPanel={() => selectDay(null)}
                onMovePlanToDay={movePlanToDay}
                onOpenDay={openDay}
              />
            )}

            {view === "agenda" && (
              <CalendarAgendaView
                anchorDate={anchorDate}
                allPlans={allPlans}
                allDeadlines={allDeadlines}
                allReminders={allReminders}
                allGoals={allGoals}
                onOpenDay={openDay}
              />
            )}

            {view === "day" && (
              <CalendarDayView
                anchorDate={anchorDate}
                allPlans={allPlans}
                allReminders={allReminders}
                allDeadlines={allDeadlines}
                allGoals={allGoals}
                onRescheduleTaskTime={reschedulePlanTime}
                onResizePlan={resizePlan}
                readOnly={offline}
              />
            )}

            {view === "week" && (
              <CalendarWeekView
                anchorDate={anchorDate}
                allPlans={allPlans}
                allReminders={allReminders}
                allDeadlines={allDeadlines}
                allGoals={allGoals}
                onRescheduleTaskTime={reschedulePlanTime}
                onResizePlan={resizePlan}
                readOnly={offline}
                onOpenDay={(day, from) => {
                  const pageWidth = document.documentElement.clientWidth || 1
                  setZoomFromX(Math.round(((from.left + from.width / 2) / pageWidth) * 100))
                  goToDate(day)
                  setView("day")
                }}
              />
            )}

            {view === "year" && (
              <CalendarYear
                year={anchorDate}
                tasks={canonicalTasks}
                plans={allPlans}
                goals={allGoals}
                habits={allHabits}
                onSelectDay={day => {
                  goToDate(day)
                  setView("day")
                }}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function CalendarDateTitle({
  title,
  date,
  onSelect,
}: {
  title: string
  date: Date
  onSelect: (date: Date) => void
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState("")

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (next) setInput(formatDateKey(date))
        setOpen(next)
      }}
    >
      <h1 className="text-page">
        <DialogTrigger asChild>
          <button
            type="button"
            aria-label={`${title} · ${t("calendar.chooseDate")}`}
            className="inline-flex items-center gap-2 rounded-md text-left [font:inherit] hover:text-primary"
          >
            {title}
            <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
          </button>
        </DialogTrigger>
      </h1>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("calendar.chooseDate")}</DialogTitle>
          <DialogDescription className="sr-only">{t("calendar.chooseDate")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={event => {
            event.preventDefault()
            const next = parseISO(input)
            if (!isValid(next)) return
            onSelect(next)
            setOpen(false)
          }}
        >
          <Input
            type="date"
            required
            aria-label={t("calendar.chooseDate")}
            value={input}
            onChange={event => setInput(event.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit">{t("calendar.chooseDate")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CalendarPage() {
  const mobile = useIsMobile()
  const [searchParams] = useSearchParams()
  const viewParam = searchParams.get("view")
  const actualView = BUILT_VIEWS.find(view => view === viewParam)
  const parsedDate = parseISO(searchParams.get("date") ?? "")
  const initialDate = isValid(parsedDate) ? parsedDate : null
  const defaultView = mobile ? (initialDate ? "month" : "agenda") : "day"

  return (
    <CalendarProvider initialView={actualView ?? defaultView} initialDate={initialDate}>
      <CalendarPageContent mobile={mobile} />
    </CalendarProvider>
  )
}
