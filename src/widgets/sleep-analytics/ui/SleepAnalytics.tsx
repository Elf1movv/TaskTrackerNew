import { useMemo, useState } from "react"
import {
  add,
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfMonth,
  endOfWeek,
  endOfYear,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from "date-fns"
import { ChevronLeft, ChevronRight } from "lucide-react"
import type { SleepEntry } from "@/entities/sleep"
import { formatDateKey, useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { byDay, summarize } from "../lib/summary"

const periods = ["days", "weeks", "months", "years"] as const
type Period = (typeof periods)[number]
function bounds(date: Date, period: Period) {
  switch (period) {
    case "years":
      return { start: startOfYear(date), end: endOfYear(date) }
    case "months":
      return { start: startOfMonth(date), end: endOfMonth(date) }
    case "weeks":
      return { start: startOfWeek(date, { weekStartsOn: 1 }), end: endOfWeek(date, { weekStartsOn: 1 }) }
    default:
      return { start: date, end: date }
  }
}

export function SleepAnalytics({
  entries,
  onSelect,
}: {
  entries: SleepEntry[]
  onSelect: (day: string) => void
}) {
  const today = useLocalDay()
  const [anchor, setAnchor] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>("weeks")
  const [view, setView] = useState(0)
  const { language } = useLanguage()
  const ru = language === "ru"
  const t = (a: string, b: string) => (ru ? a : b)
  const days = useMemo(() => byDay(entries), [entries])
  const range = bounds(parseISO(anchor ?? today), period)
  const year = period === "years"
  const fmt = (date: Date, opts: Intl.DateTimeFormatOptions) => date.toLocaleDateString(language, opts)
  const dateTitle = (date: Date) => fmt(date, { day: "numeric", month: "short", year: "numeric" })
  const title = year
    ? String(range.start.getFullYear())
    : period === "months"
      ? fmt(range.start, { month: "long", year: "numeric" })
      : period === "weeks"
        ? dateTitle(range.start) + " – " + dateTitle(range.end)
        : dateTitle(range.start)
  const getDays = (span: typeof range) =>
    eachDayOfInterval(span).flatMap(date => days.get(formatDateKey(date)) ?? [])
  const stats = summarize(getDays(range))
  const points = (year ? eachMonthOfInterval(range) : eachDayOfInterval(range)).map(date => {
    const key = formatDateKey(date)
    const label = year
      ? fmt(date, { month: "short" })
      : period === "months"
        ? String(date.getDate())
        : fmt(date, { weekday: "short", day: "numeric" })
    return { key, label, date, ...summarize(getDays(bounds(date, year ? "months" : "days"))) }
  })
  function shift(step: number) {
    const target = formatDateKey(add(range.start, { [period]: step }))
    setAnchor(target >= today ? null : target)
  }
  function select(day: string) {
    if (year) {
      setPeriod("months")
      setAnchor(day)
    } else onSelect(day)
  }
  const duration = (n: number | null) =>
    n === null
      ? "—"
      : Math.floor(Math.round(n) / 60) + t(" ч ", " h ") + (Math.round(n) % 60) + t(" мин", " min")
  const score = (q: number | null) =>
    q === null ? "—" : q.toLocaleString(language, { maximumFractionDigits: 1 }) + " / 5"
  const rate = (s: typeof stats) => (s.goals ? s.hits + " / " + s.goals : "—")
  const tabs = (labels: string[], active: number, change: (i: number) => void) => (
    <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
      {labels.map((label, i) => (
        <button
          type="button"
          key={label}
          aria-pressed={i === active}
          className={
            "min-h-9 flex-auto rounded-lg px-2 text-xs font-medium " +
            (i === active
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground")
          }
          onClick={() => change(i)}
        >
          {label}
        </button>
      ))}
    </div>
  )
  const views = ru
    ? ["Длительность", "Режим", "Качество", "Календарь"]
    : ["Duration", "Schedule", "Quality", "Calendar"]
  const quality = view === 2
  const axis = quality
    ? 5
    : Math.max(10, ...points.map(p => Math.ceil(Math.max(p.total ?? 0, p.goal ?? 0) / 120) * 2))
  const peak = axis * 60
  const from = Math.floor(Math.min(-360, ...stats.intervals.map(v => v.from)) / 360) * 360
  const to = Math.ceil(Math.max(720, ...stats.intervals.map(v => v.to)) / 360) * 360
  const tick = Math.ceil((to - from) / (360 * 10)) * 360
  const pos = (n: number) => (100 * (n - from)) / (to - from) + "%"
  const metrics = [
    [
      [t("Основной · среднее", "Main · average"), duration(stats.main)],
      [t("Всего · среднее", "Total · average"), duration(stats.total)],
    ],
    [
      [t("Интервалы основного сна", "Main sleep intervals"), stats.intervals.length],
      [t("Дни с записями", "Days logged"), stats.count],
    ],
    [
      [t("Средняя оценка", "Average rating"), score(stats.quality)],
      [t("Оценок", "Ratings"), stats.ratings],
    ],
    [
      [t("Цель достигнута", "Goal reached"), rate(stats)],
      [t("Дни с записями", "Days logged"), stats.count],
    ],
  ][view]
  const tip = (p: (typeof points)[number]) =>
    (year ? p.label : dateTitle(p.date)) + " · " + duration(p.total) + " · " + score(p.quality)
  const captions = [
    t(
      "Часы. Основной сон — синий, дневной — бирюзовый. Черта показывает цель основного сна.",
      "Hours. Blue is main sleep, teal is a nap. The mark shows the main sleep goal.",
    ),
    t(
      "Основной сон по дате пробуждения. Вертикальная линия — полночь.",
      "Main sleep by wake date. Vertical line marks midnight.",
    ),
    t("Оценки от 1 до 5. Пропуски разрывают линию.", "Ratings from 1 to 5. Gaps indicate missing ratings."),
    t(
      "Зелёный — цель достигнута, янтарный — ниже цели, серый — без цели. Пусто — нет записи.",
      "Green indicates goal met, amber below goal, grey no goal. Blank means no record.",
    ),
  ]
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-3 sm:p-5">
      <h2 className="font-semibold">{t("Статистика сна", "Sleep statistics")}</h2>
      {tabs(
        ru ? ["День", "Неделя", "Месяц", "Год"] : ["Day", "Week", "Month", "Year"],
        periods.indexOf(period),
        i => setPeriod(periods[i]),
      )}
      <div className="flex items-center justify-between text-center text-sm font-medium">
        <button
          type="button"
          className="rounded-md p-2 hover:bg-muted"
          aria-label={t("Предыдущий период", "Previous period")}
          onClick={() => shift(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        {title}
        <button
          type="button"
          className="rounded-md p-2 hover:bg-muted disabled:opacity-30"
          aria-label={t("Следующий период", "Next period")}
          disabled={formatDateKey(range.end) >= today}
          onClick={() => shift(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      {tabs(views, view, setView)}
      <div className="grid grid-cols-2 gap-2">
        {metrics.map(([name, value]) => (
          <div key={name} className="rounded-xl bg-muted/50 p-3">
            <div className="text-xs text-muted-foreground">{name}</div>
            <strong className="tabular-nums">{value}</strong>
          </div>
        ))}
      </div>
      {!stats.count && (
        <p className="text-center text-sm text-muted-foreground">
          {t("Нет завершённых записей за период", "No completed entries in this period")}
        </p>
      )}
      <div key={period + view + title} className="overflow-x-auto text-xs tabular-nums">
        {view === 3 ? (
          <div
            className={
              "grid gap-1 " +
              (year ? "grid-cols-3 sm:grid-cols-4" : period === "days" ? "grid-cols-1" : "grid-cols-7")
            }
          >
            {!year &&
              period !== "days" &&
              daysOfWeek(ru).map(label => (
                <span key={label} className="text-center text-muted-foreground">
                  {label}
                </span>
              ))}
            {points.map((p, i) => (
              <button
                key={p.key}
                type="button"
                title={tip(p)}
                disabled={p.key > today}
                onClick={() => select(p.key)}
                style={
                  !i && period === "months" ? { gridColumnStart: ((p.date.getDay() + 6) % 7) + 1 } : undefined
                }
                className={
                  "min-h-12 rounded-lg border border-transparent hover:border-primary disabled:opacity-40 " +
                  (!p.count
                    ? "!border-border"
                    : !p.goals
                      ? "bg-muted"
                      : p.hits === p.goals
                        ? "bg-emerald-500/25"
                        : "bg-amber-500/25")
                }
              >
                {year ? p.label : p.date.getDate()}
                <span className="block text-[10px]">
                  {year
                    ? rate(p)
                    : p.total !== null
                      ? Math.floor(Math.round(p.total) / 60) +
                        ":" +
                        String(Math.round(p.total) % 60).padStart(2, "0")
                      : ""}
                </span>
              </button>
            ))}
          </div>
        ) : view === 1 ? (
          <div style={{ minWidth: Math.max(240, ((to - from) / tick) * 55) }}>
            <div className="relative mr-4 ml-16 h-6">
              {Array.from({ length: Math.floor((to - from) / tick) + 1 }, (_, i) => from + i * tick).map(
                v => (
                  <span key={v} style={{ left: pos(v) }} className="absolute -translate-x-1/2 text-[10px]">
                    {tick >= 1440
                      ? Math.floor(v / 1440) + t(" дн.", " d")
                      : String((((v / 60) % 24) + 24) % 24).padStart(2, "0") + ":00"}
                  </span>
                ),
              )}
            </div>
            {points.map(p => (
              <button
                key={p.key}
                type="button"
                disabled={p.key > today}
                onClick={() => select(p.key)}
                className="flex min-h-9 w-full items-center rounded-md hover:bg-muted disabled:opacity-40"
              >
                <span className="w-16 text-left">{p.label}</span>
                <span className="relative mr-4 h-6 flex-1 rounded-md bg-muted">
                  {p.intervals.map((v, i) => (
                    <span
                      key={i}
                      className={"absolute inset-y-1 rounded-md bg-blue-500 " + (year ? "opacity-20" : "")}
                      style={{ left: pos(v.from), width: (100 * (v.to - v.from)) / (to - from) + "%" }}
                    />
                  ))}
                  <span
                    className="absolute inset-y-0 border-l border-dashed border-foreground/60"
                    style={{ left: pos(0) }}
                  />
                  {!p.intervals.length && "—"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex pt-2">
            <div className="relative h-40 w-7 shrink-0 text-muted-foreground">
              {Array.from({ length: 6 }, (_, i) => (
                <span className="absolute left-0 translate-y-1/2" style={{ bottom: 20 * i + "%" }} key={i}>
                  {Number(((axis * i) / 5).toFixed(1))}
                </span>
              ))}
            </div>
            <div className="relative flex flex-1" style={{ minWidth: points.length * 46 }}>
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-40 w-full overflow-visible"
              >
                {[0, 1, 2, 3, 4, 5].map(i => (
                  <line key={i} x1="0" x2="100%" y1={20 * i + "%"} y2={20 * i + "%"} stroke="var(--border)" />
                ))}
                {quality &&
                  points.map((p, i) => {
                    const prev = points[i - 1]?.quality
                    if (p.quality == null) return null
                    const x = (100 * (i + 0.5)) / points.length + "%",
                      y = 100 - p.quality * 20 + "%"
                    return (
                      <g key={p.key}>
                        {prev != null && (
                          <line
                            x1={(100 * (i - 0.5)) / points.length + "%"}
                            x2={x}
                            y1={100 - prev * 20 + "%"}
                            y2={y}
                            stroke="currentColor"
                            strokeWidth="2"
                          />
                        )}
                        <circle cx={x} cy={y} r="4" fill="currentColor" />
                      </g>
                    )
                  })}
              </svg>
              {points.map(p => (
                <button
                  type="button"
                  key={p.key}
                  title={tip(p)}
                  disabled={p.key > today}
                  onClick={() => select(p.key)}
                  className="relative flex flex-1 flex-col items-center rounded-md hover:bg-primary/5 disabled:opacity-40"
                >
                  <span className="relative flex h-40 w-6 flex-col-reverse rounded-sm">
                    {!quality && (
                      <>
                        <span
                          className="rounded-sm bg-blue-500"
                          style={{ height: (100 * ((p.total ?? 0) - (p.nap ?? 0))) / peak + "%" }}
                        />
                        <span
                          className="rounded-sm bg-teal-500"
                          style={{ height: (100 * (p.nap ?? 0)) / peak + "%" }}
                        />
                        {p.goal != null && (
                          <span
                            className="absolute -inset-x-1 border-t-2 border-amber-500"
                            style={{ bottom: (100 * p.goal) / peak + "%" }}
                          />
                        )}
                      </>
                    )}
                  </span>
                  <span className="mt-2">{p.label}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {quality
                      ? (p.quality?.toFixed(1) ?? "—")
                      : p.total == null
                        ? "—"
                        : Math.floor(Math.round(p.total) / 60) +
                          ":" +
                          String(Math.round(p.total) % 60).padStart(2, "0")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {captions[view]}{" "}
        {year &&
          [
            t(
              "Средние по месяцам. Нажмите месяц для деталей.",
              "Monthly averages. Select a month for details.",
            ),
            t(
              "Чем темнее полоса, тем чаще в это время вы спали.",
              "Overlapping intervals show recurring sleep times.",
            ),
            "",
            t("Дни достижения цели из дней с целью.", "Days meeting goal out of days with a goal."),
          ][view]}
      </p>
    </section>
  )
}
function daysOfWeek(ru: boolean) {
  return ru ? ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
}
