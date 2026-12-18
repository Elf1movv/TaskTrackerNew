import { lazy, Suspense, useMemo, useState, type CSSProperties } from "react"
import { endOfWeek, format, startOfWeek } from "date-fns"
import { ChevronLeft, ChevronRight, PanelRight, PanelTop } from "lucide-react"
import { useHabitGroups, getHabitGroupTitle } from "@/entities/habit-group"
import { type Habit } from "@/entities/habit"
import { formatDateKey, useLocalDay } from "@/shared/lib/date"
import {
  capitalizeFirst,
  formatDayRange,
  getDateLocale,
  getWeekdayLabels,
  useLanguage,
} from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { getHabitHistorySummary } from "../lib/habitHistorySummary"
import {
  getPeriodDays,
  getYearMonths,
  isCurrentOrFuturePeriod,
  shiftPeriodAnchor,
  type HabitHistoryPeriod,
} from "../lib/periodColumns"
import { HabitGroupAccordionItem } from "./HabitGroupAccordionItem"

const HabitHistoryChart = lazy(() =>
  import("./HabitHistoryChart").then(module => ({ default: module.HabitHistoryChart })),
)

const periods = ["day", "week", "month", "year"] as const

export function HabitHistoryGrid({ habits }: { habits: Habit[] }) {
  const { habitGroups } = useHabitGroups()
  const { t, language } = useLanguage()
  const todayKey = useLocalDay()
  const today = useMemo(() => new Date(todayKey + "T12:00:00"), [todayKey])
  const locale = getDateLocale(language)
  const weekdays = getWeekdayLabels(language)
  const [period, setPeriod] = useState<HabitHistoryPeriod>("week")
  const [anchor, setAnchor] = useState(() => new Date())
  const [side, setSide] = useState(false)
  const grouped = useMemo(
    () =>
      habitGroups.map(group => {
        const list = habits.filter(habit => habit.groupId === group.id)
        const { completed, total } = getHabitHistorySummary(list, period, anchor, today)
        return { group, list, completed, total }
      }),
    [habitGroups, habits, period, anchor, today],
  )
  const days = period === "week" || period === "month" ? getPeriodDays(period, anchor) : null
  const months = period === "year" ? getYearMonths(anchor) : null
  const dates = days ?? months ?? []
  const { chartData, completed, total } = useMemo(
    () => getHabitHistorySummary(habits, period, anchor, today),
    [habits, period, anchor, today],
  )
  const percent = total ? Math.round((completed / total) * 100) : 0
  const data =
    period === "day"
      ? grouped.map(({ group, completed }) => ({
          label: getHabitGroupTitle(group, t),
          value: completed,
        }))
      : chartData.map((point, index) => ({
          label: period === "year" ? format(dates[index], "LLL", { locale }) : point.label,
          value: point.value,
          future: formatDateKey(dates[index]) > todayKey,
        }))

  const periodLabel =
    period === "day"
      ? capitalizeFirst(format(anchor, "EEEE, d MMMM", { locale }))
      : period === "week"
        ? formatDayRange(
            startOfWeek(anchor, { weekStartsOn: 1 }),
            endOfWeek(anchor, { weekStartsOn: 1 }),
            language,
          )
        : period === "month"
          ? capitalizeFirst(format(anchor, "LLLL yyyy", { locale }))
          : format(anchor, "yyyy")
  const layoutLabel = t(side ? "habits.graphAbove" : "habits.graphAside")
  // Month needs 224px for the title, 18px for the block edges and an 8px end gutter.
  const minMatrixWidth =
    period === "month"
      ? 250 + dates.length * 18
      : period === "year"
        ? 550
        : period === "week"
          ? 410
          : undefined
  const matrixStyle = {
    "--habit-columns": `var(--habit-name-width) repeat(${dates.length}, minmax(0, 1fr)) 8px`,
    minWidth: minMatrixWidth,
  } as CSSProperties

  function drillDown(index: number) {
    const target = dates[index]
    if (!target || formatDateKey(target) > todayKey) return
    setAnchor(target)
    setPeriod(period === "year" ? "month" : "day")
  }

  return (
    <div data-desktop-habits data-habit-layout={side ? "side" : "top"} className="@container space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center rounded-lg bg-fill p-0.5"
            role="group"
            aria-label={t("habits.periodNav")}
          >
            {periods.map(value => (
              <button
                type="button"
                key={value}
                aria-pressed={value === period}
                data-habit-period-choice={value}
                className="rounded-md px-2.5 py-1.5 text-meta text-muted-foreground aria-pressed:bg-seg aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-card"
                onClick={() => {
                  if (value === period) return
                  setPeriod(value)
                  setAnchor(today)
                }}
              >
                {t(`habits.period.${value}`)}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            data-habit-layout-toggle
            aria-label={layoutLabel}
            title={layoutLabel}
            onClick={() => setSide(value => !value)}
          >
            {side ? <PanelTop size={17} aria-hidden /> : <PanelRight size={17} aria-hidden />}
          </Button>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label={t("habits.periodNav")}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("habits.periodPrev")}
            onClick={() => setAnchor(date => shiftPeriodAnchor(period, date, -1))}
          >
            <ChevronLeft size={16} aria-hidden />
          </Button>
          <span data-period-label aria-live="polite" className="text-center text-meta font-semibold">
            {periodLabel}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("habits.periodNext")}
            disabled={isCurrentOrFuturePeriod(period, anchor, today)}
            onClick={() => setAnchor(date => shiftPeriodAnchor(period, date, 1))}
          >
            <ChevronRight size={16} aria-hidden />
          </Button>
        </div>
      </div>

      <div
        className={
          side
            ? "grid items-start gap-3 @min-[690px]:grid-cols-[minmax(0,1fr)_minmax(15rem,34%)]"
            : "grid gap-3"
        }
      >
        <section
          data-habit-overview
          className={`min-w-0 rounded-xl border border-border bg-card p-3.5 ${side ? "@min-[690px]:col-start-2 @min-[690px]:row-start-1" : ""}`}
        >
          <h2 className="text-title font-bold">{t("habits.allHabits")}</h2>
          <p data-habit-overview-count aria-live="polite" className="mt-1 text-meta text-muted-foreground">
            {t("habits.page.summaryLabel")} {t("habits.page.summary", { completed, total, percent })}
          </p>
          {habits.length > 0 && data.length > 0 && (
            <div
              className={
                !side && period !== "day"
                  ? period === "month"
                    ? "@min-[750px]:pl-[calc(clamp(11rem,27cqw,13.75rem)-19px)]"
                    : "@min-[550px]:pl-[calc(clamp(11rem,27cqw,13.75rem)-19px)]"
                  : undefined
              }
            >
              <Suspense fallback={<div className="h-36" />}>
                <HabitHistoryChart
                  data={data}
                  seriesName={t("habits.page.summaryLabel")}
                  onPoint={period === "day" ? undefined : drillDown}
                />
              </Suspense>
            </div>
          )}
          {side && grouped.length > 0 && (
            <div className="mt-2 grid gap-1 border-t border-border pt-2">
              {grouped.map(({ group, completed, total }) => {
                return (
                  <div key={group.id} className="flex justify-between gap-2 text-meta text-muted-foreground">
                    <span className="[overflow-wrap:anywhere]">{getHabitGroupTitle(group, t)}</span>
                    <span className="shrink-0 tabular-nums">
                      {t("habits.historyCount", { completed, total })}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section
          data-habit-matrix
          className={`min-w-0 rounded-xl border border-border bg-card p-3.5 ${side ? "@min-[690px]:col-start-1 @min-[690px]:row-start-1" : ""}`}
        >
          <div
            className="overflow-x-auto [--habit-name-width:clamp(14rem,27%,17rem)]"
            role="region"
            aria-label={t("habits.historyMatrix")}
            tabIndex={0}
          >
            <div className="space-y-2" style={matrixStyle}>
              {dates.length > 0 && (
                <div
                  data-habit-grid-dates
                  className="mx-[9px] grid items-end pb-0.5 text-center text-caption text-muted-foreground"
                  style={{ gridTemplateColumns: "var(--habit-columns)" }}
                >
                  <span />
                  {dates.map(date => {
                    const key = formatDateKey(date)
                    const current =
                      period === "year" ? key.slice(0, 7) === todayKey.slice(0, 7) : key === todayKey
                    return (
                      <span key={key} className={current ? "font-bold text-primary" : ""}>
                        {period === "week" && (
                          <span className="block">{weekdays[(date.getDay() + 6) % 7]}</span>
                        )}
                        {period === "year" ? format(date, "LLL", { locale }) : date.getDate()}
                      </span>
                    )
                  })}
                </div>
              )}
              {grouped.map(({ group, list, completed, total }) => (
                <HabitGroupAccordionItem
                  key={group.id}
                  group={group}
                  habits={list}
                  period={period}
                  anchor={anchor}
                  today={today}
                  days={days}
                  months={months}
                  completed={completed}
                  total={total}
                />
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
