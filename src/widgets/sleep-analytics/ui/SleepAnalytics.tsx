import { useEffect, useMemo, useRef, useState } from "react"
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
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
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(240)
  useEffect(() => {
    if (!plot.current || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current)
    return () => observer.disconnect()
  }, [])
  const month = period === "months"
  const columns = month ? (width >= 850 ? 3 : 2) : 1
  const rowWidth = (width - 16 * (columns - 1)) / columns
  const shortHours = month && rowWidth < 200
  const divisions = Math.max(
    1,
    Math.floor((rowWidth - (shortHours ? 34 : month ? 52 : 84)) / (shortHours ? 22 : 38)),
  )
  const tick = Math.ceil((to - from) / (360 * divisions)) * 360
  const column = (width - 30) / points.length
  const compact = column < (month ? 32 : 48)
  const stride = Math.max(1, Math.ceil((year ? 38 : 22) / Math.max(1, column)))
  const perColumn = Math.ceil(points.length / columns)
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
    <section className="min-w-0 space-y-2 rounded-2xl border border-border bg-card p-3 sm:px-4">
      <div className="grid items-center gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,1.25fr)]">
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
      </div>
      <div className="grid grid-cols-2 gap-2">
        {metrics.map(([name, value]) => (
          <div
            key={name}
            className="flex flex-wrap items-center justify-between gap-x-2 rounded-xl bg-muted/50 px-3 py-2"
          >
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
      <div ref={plot} className="min-w-0 text-xs tabular-nums">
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
                aria-label={tip(p)}
                disabled={p.key > today}
                onClick={() => select(p.key)}
                style={
                  !i && period === "months" ? { gridColumnStart: ((p.date.getDay() + 6) % 7) + 1 } : undefined
                }
                className={
                  "min-h-10 min-w-0 rounded-lg border border-transparent hover:border-primary disabled:opacity-40 " +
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
                <span className={width < 260 && !year ? "sr-only" : "block text-[10px]"}>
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
          <div
            className="grid gap-4"
            style={{ gridTemplateColumns: "repeat(" + columns + ", minmax(0, 1fr))" }}
          >
            {Array.from({ length: columns }, (_, i) => points.slice(i * perColumn, (i + 1) * perColumn)).map(
              rows => (
                <div key={rows[0].key}>
                  <div
                    className={
                      "relative h-5 " + (shortHours ? "ml-6 mr-2.5" : month ? "ml-8 mr-5" : "ml-16 mr-5")
                    }
                  >
                    {Array.from(
                      { length: Math.floor((to - from) / tick) + 1 },
                      (_, i) => from + i * tick,
                    ).map(v => (
                      <span
                        key={v}
                        style={{ left: pos(v) }}
                        className="absolute -translate-x-1/2 text-[10px]"
                      >
                        {tick >= 1440
                          ? Math.floor(v / 1440) + t(" дн.", " d")
                          : String((((v / 60) % 24) + 24) % 24).padStart(2, "0") + (shortHours ? "" : ":00")}
                      </span>
                    ))}
                  </div>
                  {rows.map(p => (
                    <button
                      key={p.key}
                      type="button"
                      aria-label={tip(p)}
                      title={tip(p)}
                      disabled={p.key > today}
                      onClick={() => select(p.key)}
                      className={
                        "flex w-full items-center rounded-md hover:bg-muted disabled:opacity-40 " +
                        (month ? "h-4 text-[11px]" : year ? "h-5" : "h-7")
                      }
                    >
                      <span
                        className={shortHours ? "w-6 text-left" : month ? "w-8 text-left" : "w-16 text-left"}
                      >
                        {p.label}
                      </span>
                      <span
                        className={
                          "relative flex-1 rounded-md bg-muted " +
                          (shortHours ? "mr-2.5 h-3" : month ? "mr-5 h-3" : "mr-5 h-5")
                        }
                      >
                        {p.intervals.map((v, i) => (
                          <span
                            key={i}
                            className={
                              "absolute inset-y-0.5 rounded-md bg-blue-500 " + (year ? "opacity-20" : "")
                            }
                            style={{ left: pos(v.from), width: (100 * (v.to - v.from)) / (to - from) + "%" }}
                          />
                        ))}
                        <span
                          className="absolute inset-y-0 border-l border-dashed border-foreground/60"
                          style={{ left: pos(0) }}
                        />
                        {!p.intervals.length && (
                          <span className="absolute inset-0 flex items-center justify-center">—</span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              ),
            )}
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
            <div className="relative flex min-w-0 flex-1">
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
                        <circle cx={x} cy={y} r={column < 12 ? 2 : 4} fill="currentColor" />
                      </g>
                    )
                  })}
              </svg>
              {points.map((p, i) => (
                <button
                  type="button"
                  key={p.key}
                  title={tip(p)}
                  aria-label={tip(p)}
                  disabled={p.key > today}
                  onClick={() => select(p.key)}
                  className="relative flex min-w-0 flex-1 flex-col items-center rounded-md hover:bg-primary/5 disabled:opacity-40"
                >
                  <span className="relative flex h-40 w-3/4 max-w-8 flex-col-reverse rounded-sm">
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
                            className="absolute inset-x-0 border-t-2 border-amber-500"
                            style={{ bottom: (100 * p.goal) / peak + "%" }}
                          />
                        )}
                      </>
                    )}
                  </span>
                  <span className="mt-2 h-4 whitespace-nowrap text-[10px]">
                    {i % stride === 0 &&
                      (i === 0 || (points.length - i - 0.5) * column >= (year ? 18 : 8)) &&
                      (compact && period === "weeks" ? p.date.getDate() : p.label)}
                  </span>
                  {!compact && (
                    <span className="text-[10px] text-muted-foreground">
                      {quality
                        ? (p.quality?.toFixed(1) ?? "—")
                        : p.total == null
                          ? "—"
                          : Math.floor(Math.round(p.total) / 60) +
                            ":" +
                            String(Math.round(p.total) % 60).padStart(2, "0")}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {view !== 3 && (month || compact) && (
        <Select value="" onValueChange={select}>
          <SelectTrigger
            className="w-full min-w-0"
            aria-label={year ? t("Выбрать месяц", "Select month") : t("Выбрать день", "Select day")}
          >
            <SelectValue
              placeholder={year ? t("Выбрать месяц", "Select month") : t("Выбрать день", "Select day")}
            />
          </SelectTrigger>
          <SelectContent>
            {points.map(p => (
              <SelectItem key={p.key} value={p.key} disabled={p.key > today}>
                {tip(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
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
