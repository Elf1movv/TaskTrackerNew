import { useId } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import { formatDateKey } from "@/shared/lib/date"
import { periods, type useAnalyticsPeriod } from "./use-analytics-period"
type State = ReturnType<typeof useAnalyticsPeriod>
export function AnalyticsHeader({
  state,
  heading,
  views,
  metrics,
  compactHeader = false,
}: {
  state: State
  heading: React.ReactNode
  views: string[]
  compactHeader?: boolean
  metrics: (string | number)[][]
}) {
  const { period, setPeriod, shift, title, t, ru, today, range, view, setView } = state
  const tabs = (labels: string[], active: number, change: (i: number) => void) => (
    <div
      className={
        compactHeader
          ? "grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" +
            (labels.length === 4 ? " @min-[420px]:grid-cols-4" : "")
          : "flex flex-wrap gap-1 rounded-xl bg-muted p-1"
      }
    >
      {labels.map((label, i) => (
        <button
          type="button"
          key={label}
          aria-pressed={i === active}
          className={
            (compactHeader
              ? "min-h-9 rounded-lg px-1 text-xs font-semibold transition-colors "
              : "min-h-9 flex-auto rounded-lg px-2 text-xs font-medium ") +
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
  return (
    <>
      <div
        className={
          compactHeader
            ? "grid items-center gap-3 @min-[700px]:grid-cols-[minmax(13rem,1fr)_minmax(25rem,1.4fr)]"
            : "grid items-center gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,1.25fr)]"
        }
      >
        <h2 className="font-semibold">{heading}</h2>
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
      <div className={compactHeader ? "flex flex-wrap gap-2" : "grid grid-cols-2 gap-2"}>
        {metrics.map(([name, value]) => (
          <div
            key={name}
            className={
              compactHeader
                ? "flex flex-wrap items-center gap-x-2 rounded-lg bg-muted/50 px-3 py-2 text-sm"
                : "flex flex-wrap items-center justify-between gap-x-2 rounded-xl bg-muted/50 px-3 py-2"
            }
          >
            <div className="text-xs text-muted-foreground">{name}</div>
            <strong className="tabular-nums">{value}</strong>
          </div>
        ))}
      </div>
    </>
  )
}
export function AnalyticsCalendar<P extends State["points"][number]>({
  state,
  points,
  tip,
  select,
  color,
  cellStyle,
  value,
}: {
  state: State
  points: P[]
  tip: (p: P) => string
  select: (key: string) => void
  color: (p: P) => string
  cellStyle?: (p: P) => React.CSSProperties | undefined
  value: (p: P) => string
}) {
  const { period, year, ru, today, width } = state
  return (
    <div
      className={
        "grid gap-1 " +
        (year ? "grid-cols-3 sm:grid-cols-4" : period === "days" ? "grid-cols-1" : "grid-cols-7")
      }
    >
      {!year &&
        period !== "days" &&
        daysOfWeek(ru).map((label, index, labels) => (
          <span key={label} className="text-center text-muted-foreground">
            {period === "weeks" ? labels[(state.range.start.getDay() + 6 + index) % 7] : label}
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
          style={{
            ...cellStyle?.(p),
            gridColumnStart: !i && period === "months" ? ((p.date.getDay() + 6) % 7) + 1 : undefined,
          }}
          className={
            "min-h-10 min-w-0 rounded-lg border border-transparent hover:border-primary disabled:opacity-40 " +
            color(p)
          }
        >
          {year ? p.label : p.date.getDate()}
          <span className={width < 260 && !year ? "sr-only" : "block text-[10px]"}>{value(p)}</span>
        </button>
      ))}
    </div>
  )
}
function daysOfWeek(ru: boolean) {
  return ru ? ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
}

export function AnalyticsPicker<P extends { key: string }>({
  state,
  points,
  select,
  tip,
  name,
}: {
  state: State
  points: P[]
  select: (key: string) => void
  tip: (p: P) => string
  name?: string
}) {
  const { year, t } = state
  return (
    <Select value="" onValueChange={select}>
      <SelectTrigger
        className="w-full min-w-0"
        aria-label={name ?? (year ? t("Выбрать месяц", "Select month") : t("Выбрать день", "Select day"))}
      >
        <SelectValue
          placeholder={name ?? (year ? t("Выбрать месяц", "Select month") : t("Выбрать день", "Select day"))}
        />
      </SelectTrigger>
      <SelectContent>
        {points.map(p => (
          <SelectItem key={p.key} value={p.key} disabled={p.key.slice(0, 10) > state.today}>
            {tip(p)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
export function AnalyticsPlot({
  points,
  column,
  axis = 5,
  palette,
  highlighted,
  children,
}: {
  points: { key: string; quality: number | null; min?: number; max?: number }[]
  column: number
  axis?: number
  palette?: readonly string[]
  highlighted?: string
  children: React.ReactNode
}) {
  const gradient = useId()
  const paint = palette ? `url(#${gradient})` : "currentColor"
  return (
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
          {palette && (
            <defs>
              <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="100%" y2="0%">
                {palette.map((color, i) => (
                  <stop key={i} offset={(i + 1) / axis} stopColor={color} />
                ))}
              </linearGradient>
            </defs>
          )}
          {[0, 1, 2, 3, 4, 5].map(i => (
            <line key={i} x1="0" x2="100%" y1={20 * i + "%"} y2={20 * i + "%"} stroke="var(--border)" />
          ))}
          {points.map((p, i) => {
            const prev = points[i - 1]?.quality
            if (p.quality == null) return null
            const x = (100 * (i + 0.5)) / points.length + "%",
              y = 100 - p.quality * 20 + "%"
            return (
              <g key={p.key}>
                {p.min != null && p.max != null && p.min !== p.max && (
                  <line
                    x1={x}
                    x2={x}
                    y1={100 - p.min * 20 + "%"}
                    y2={100 - p.max * 20 + "%"}
                    strokeWidth={Math.min(7, Math.max(1, column * 0.55))}
                    strokeLinecap="round"
                    className={palette ? undefined : "stroke-teal-500/70"}
                    stroke={palette ? paint : undefined}
                  />
                )}
                {prev != null && (
                  <line
                    x1={(100 * (i - 0.5)) / points.length + "%"}
                    x2={x}
                    y1={100 - prev * 20 + "%"}
                    y2={y}
                    stroke={paint}
                    strokeWidth={palette ? 3 : 2}
                    strokeLinecap="round"
                  />
                )}
                {highlighted === p.key && <circle cx={x} cy={y} r="14" opacity=".24" fill={paint} />}
                <circle
                  cx={x}
                  cy={y}
                  r={highlighted === p.key ? 7 : column < 12 ? 2 : 4}
                  fill={paint}
                  stroke={highlighted === p.key ? "var(--card)" : undefined}
                  strokeWidth="2"
                />
              </g>
            )
          })}
        </svg>
        {children}
      </div>
    </div>
  )
}
