import { lazy, Suspense, useMemo, useState } from "react"
import { endOfWeek, format, startOfWeek } from "date-fns"
import { ChevronLeft, ChevronRight, PanelRight, PanelTop } from "lucide-react"
import { useHabitGroups, getHabitGroupTitle } from "@/entities/habit-group"
import { type Habit } from "@/entities/habit"
import { formatDateKey, useLocalDay } from "@/shared/lib/date"
import { capitalizeFirst, formatDayRange, getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { getHabitHistorySummary } from "../lib/habitHistorySummary"
import {
  getPeriodDays,
  getYearMonths,
  isCurrentOrFuturePeriod,
  shiftPeriodAnchor,
  type HabitHistoryPeriod,
} from "../lib/periodColumns"
import { HabitPanel } from "./HabitPanel"
import { useHistoryControls } from "./HistoryControls"

const HabitHistoryChart = lazy(() =>
  import("./HabitHistoryChart").then(module => ({ default: module.HabitHistoryChart })),
)

const periods = ["day", "week", "month", "year"] as const

export function HabitHistoryGrid({ habits: all }: { habits: Habit[] }) {
  const { habitGroups } = useHabitGroups()
  const { t, language } = useLanguage()
  const todayKey = useLocalDay()
  const today = useMemo(() => new Date(todayKey + "T12:00:00"), [todayKey])
  const locale = getDateLocale(language)
  const { habits, filtered, hidden, pick, toggle } = useHistoryControls(all)
  const [period, setPeriod] = useState<HabitHistoryPeriod>("week")
  const [anchor, setAnchor] = useState(() => new Date())
  const [right, setRight] = useState(false)
  const side = right && !hidden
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
          {!hidden && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              data-habit-layout-toggle
              aria-label={layoutLabel}
              title={layoutLabel}
              onClick={() => setRight(value => !value)}
            >
              {side ? <PanelTop size={17} aria-hidden /> : <PanelRight size={17} aria-hidden />}
            </Button>
          )}
          {toggle}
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

      {pick}
      <div
        className={
          side
            ? "grid items-start gap-3 @min-[690px]:grid-cols-[minmax(0,1fr)_minmax(15rem,34%)]"
            : "grid gap-3"
        }
      >
        {!hidden && (
          <section
            data-habit-overview
            className={`min-w-0 rounded-xl border border-border bg-card p-3.5 ${side ? "@min-[690px]:col-start-2 @min-[690px]:row-start-1" : ""}`}
          >
            <p data-habit-overview-count aria-live="polite" className="mt-1 text-meta text-muted-foreground">
              {t("habits.page.summaryLabel")} {t("habits.page.summary", { completed, total, percent })}
            </p>
            {habits.length > 0 && data.length > 0 && (
              <div className="min-w-0">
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
                    <div
                      key={group.id}
                      className="flex justify-between gap-2 text-meta text-muted-foreground"
                    >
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
        )}

        <section
          data-habit-matrix
          className={`min-w-0 ${side ? "@min-[690px]:col-start-1 @min-[690px]:row-start-1" : ""}`}
        >
          <HabitPanel
            habits={habits}
            today={todayKey}
            view={{
              period,
              anchor,
              filtered,
              onPickMonth: m => {
                setAnchor(m)
                setPeriod("month")
              },
            }}
          />
        </section>
      </div>
    </div>
  )
}
