import { InfoPopover } from "@/shared/ui/offline-info"
import { useAnalyticsPeriod } from "@/shared/ui/use-analytics-period"
import { useState, useMemo, type ReactNode } from "react"
import { eachDayOfInterval } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import { AnalyticsHeader, AnalyticsCalendar, AnalyticsPicker, AnalyticsPlot } from "@/shared/ui/analytics"
import { RatingFace } from "@/shared/ui/rating-face"
import { factorLabel, ratingLabel, type MoodEntry } from "@/entities/mood"
import { indexDays, summarize, factorsFor } from "../lib/summary"

interface Props {
  entries: MoodEntry[]
  history?: (items: MoodEntry[], period: string) => ReactNode
  onSelect: (entries: MoodEntry[], title: string, scope: string) => void
}

const colors = ["", "bg-rose-500/25", "bg-orange-500/25", "bg-muted", "bg-teal-500/25", "bg-emerald-500/35"]

export function MoodAnalytics({ entries, onSelect: choose, history }: Props) {
  const [highlighted, highlight] = useState<string>()
  const state = useAnalyticsPeriod()
  const { t, ru, language, year, period, view, width, plot, range, today, openMonth, dateTitle } = state
  const scope = period + formatDateKey(range.start) + formatDateKey(range.end)
  const onSelect = (rows: MoodEntry[], label: string) => choose(rows, label, scope)
  const day = period === "days"
  const days = useMemo(() => indexDays(entries), [entries])
  const group = (span: typeof range) =>
    eachDayOfInterval(span).map(date => days.get(formatDateKey(date)) ?? [])
  const groups = group(range)
  const stats = summarize(groups)
  const items = stats.entries
  const total = items.length
  const tagged = items.filter(e => e.factors.length).length
  const fmt = (n: number | null) =>
    n === null ? "—" : n.toLocaleString(language, { maximumFractionDigits: 1 })
  const calendar = state.points.map(p => ({ ...p, ...summarize(group(p.span)) }))
  const points = day
    ? [...items]
        .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt))
        .map(e => {
          const label = new Date(e.recordedAt).toLocaleTimeString(language, {
            hourCycle: "h23",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: e.timeZone,
          })
          return { ...calendar[0], key: calendar[0].key + "-" + e.id, label, ...summarize([[e]]) }
        })
    : calendar
  const col = (width - 30) / Math.max(points.length, 1)
  const stride = Math.max(1, Math.ceil((day || year ? 46 : 25) / Math.max(0.1, col)))
  const title = (p: (typeof points)[number]) =>
    year ? p.label : day && p.key.length > 10 ? dateTitle(p.date) + " · " + p.label : dateTitle(p.date)
  const tip = (p: (typeof points)[number]) =>
    title(p) +
    " · " +
    (p.count
      ? fmt(p.quality) + " / 5" + (p.min !== p.max ? " (" + p.min + "–" + p.max + ")" : "")
      : t("Нет записей", "No entries"))
  const select = (key: string) => {
    if (year) {
      openMonth(key)
      return
    }
    const p = points.find(i => i.key === key) ?? calendar.find(i => i.key === key)
    if (p) onSelect(p.entries, title(p))
  }
  const factors = factorsFor(items)
  const views = ru ? ["Динамика", "Календарь"] : ["Trend", "Calendar"]
  const metrics = [
    [t("Среднее по дням", "Daily average"), fmt(stats.quality) + " / 5"],
    [t("Дней с записями", "Days logged"), stats.count + t(" из ", " of ") + groups.length],
  ]
  const caption = [
    day
      ? t("Каждая точка — отдельная отметка по времени внесения.", "Each point is a check-in in time order.")
      : t(
          "Точка — среднее, бирюзовая полоса — диапазон оценок. Дни имеют одинаковый вес, пропуски не учитываются.",
          "Dots show averages and teal bars show ranges. Recorded days have equal weight. Gaps are excluded.",
        ),
    t(
      "Здесь учитывается каждая отметка, в том числе без факторов.",
      "All check-ins count, including those without factors.",
    ),
    year
      ? t(
          "Каждая ячейка показывает среднее за месяц. Дни без записей пропускаются.",
          "Each cell shows a monthly average. Days without entries are excluded.",
        )
      : t(
          "Число под датой — средняя оценка за день, цвет соответствует округлённой оценке. Прочерк означает, что записей нет. Нажмите на день, чтобы увидеть отметки.",
          "Each date shows the daily average. Colour reflects the rounded rating. A dash means no entries. Select a day to see its check-ins.",
        ),
    t(
      "Одна отметка может иметь несколько факторов. Среднее по отметкам не объясняет причину настроения.",
      "One check-in can include several factors. Average ratings do not explain the cause of a mood.",
    ),
  ]
  const panel = "min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4"
  return (
    <div className="@container">
      <div className="grid gap-4 @min-[860px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <section className={panel + " @container"}>
            <AnalyticsHeader
              compactHeader
              state={state}
              heading={
                <span className="inline-flex items-center">
                  {t("Статистика настроения", "Mood statistics")}
                  <InfoPopover label={t("Как читать статистику", "Reading the statistics")}>
                    {caption[view === 0 ? 0 : 2]}{" "}
                    {year && t("Выберите месяц для подробностей.", "Select a month for details.")}
                  </InfoPopover>
                </span>
              }
              views={views}
              metrics={metrics}
            />
            <div ref={plot} className="min-w-0 text-xs tabular-nums">
              {!total && (
                <p className="py-2 text-center text-sm text-muted-foreground">
                  {t("Нет отметок за период", "No check-ins this period")}
                </p>
              )}
              {view === 0 && points.length > 0 && (
                <>
                  <AnalyticsPlot
                    column={col}
                    points={points}
                    palette={["#eb466e", "#f58c32", "#7292db", "#12adc0", "#0bb678"]}
                    highlighted={highlighted}
                  >
                    {points.map((p, i) => (
                      <button
                        type="button"
                        key={p.key}
                        onClick={() => select(p.key)}
                        disabled={p.key.slice(0, 10) > today}
                        onPointerEnter={() => highlight(p.key)}
                        onPointerDown={() => highlight(p.key)}
                        onPointerLeave={() => highlight(undefined)}
                        onFocus={() => highlight(p.key)}
                        onBlur={() => highlight(undefined)}
                        title={tip(p)}
                        aria-label={tip(p)}
                        className="relative flex min-w-0 flex-1 flex-col items-center rounded-md hover:bg-primary/5 disabled:opacity-40"
                      >
                        <span className="h-40" />
                        <span className="mt-2 h-4 whitespace-nowrap text-[10px]">
                          {i % stride === 0 &&
                            (i === 0 || (points.length - i - 0.5) * col >= (year || day ? 19 : 9)) &&
                            (period === "weeks" && col < 48 ? p.date.getDate() : p.label)}
                        </span>
                        {col >= 28 && (
                          <span className="text-[10px] text-muted-foreground">{fmt(p.quality)}</span>
                        )}
                      </button>
                    ))}
                  </AnalyticsPlot>
                  {(col < 42 || state.month) && (
                    <AnalyticsPicker
                      state={state}
                      points={points}
                      select={select}
                      tip={tip}
                      name={day ? t("Выбрать отметку", "Select check-in") : undefined}
                    />
                  )}
                </>
              )}
              {view === 1 && (
                <AnalyticsCalendar
                  state={state}
                  points={calendar}
                  select={select}
                  tip={tip}
                  color={p => (p.quality == null ? "!border-border" : colors[Math.round(p.quality)])}
                  value={p => fmt(p.quality)}
                />
              )}
            </div>
          </section>
          {history?.(items, scope)}
        </div>
        <div className="min-w-0 space-y-4">
          <section className={panel}>
            <div className="flex items-center">
              <h2>{t("Факторы", "Factors")}</h2>
              <InfoPopover label={t("Как считаются факторы", "About factors")}>
                {caption[3]}
                {tagged > 0 && factors.some(f => f.days < 3) && (
                  <p className="text-muted-foreground">
                    {t(
                      "Для факторов с записями менее чем за три дня сравнивать оценки пока рано.",
                      "Factors logged on fewer than three days have little data to compare.",
                    )}
                  </p>
                )}
              </InfoPopover>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("С факторами", "With factors")} {tagged} / {total} · {t("Без факторов", "Without factors")}{" "}
              {total - tagged}
            </p>
            <div className="text-sm">
              {!tagged && (
                <p className="py-2 text-center text-muted-foreground">
                  {t("В этом периоде факторы не указаны", "No factors recorded in this period")}
                </p>
              )}
              {factors.map(({ factor, items: rows, days: count, mean }) => {
                const label = factorLabel(factor, language)
                return (
                  <button
                    type="button"
                    key={factor}
                    className="block w-full space-y-1 rounded-lg p-2 text-left hover:bg-muted"
                    onClick={() => onSelect(rows, label)}
                  >
                    <span className="flex flex-wrap justify-between gap-x-2">
                      <strong>{label}</strong>
                      <span>
                        {t("Среднее", "Average")} {fmt(mean)} / 5
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="h-2 min-w-0 flex-1 rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-teal-500"
                          style={{ width: (100 * rows.length) / total + "%" }}
                        />
                      </span>
                      <span>
                        {t("Отметок", "Check-ins")} {rows.length} · {t("дней", "days")} {count}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
          <section className={panel}>
            <div className="flex items-center">
              <h2>{t("Распределение", "Distribution")}</h2>
              <InfoPopover label={t("Как читать распределение", "About distribution")}>
                {caption[1]}
              </InfoPopover>
            </div>
            <div className="text-sm">
              {[5, 4, 3, 2, 1].map(score => {
                const rows = items.filter(e => e.score === score)
                const label = ratingLabel(score, language)
                return (
                  <button
                    type="button"
                    key={score}
                    disabled={!rows.length}
                    onClick={() => onSelect(rows, label)}
                    className="grid min-h-10 w-full grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2 rounded-lg text-left enabled:hover:bg-muted"
                  >
                    <span className="flex items-center gap-1 [overflow-wrap:anywhere]">
                      <RatingFace value={score} />
                      {label}
                    </span>
                    <span className="h-2 rounded-full bg-muted">
                      <span
                        className={
                          "block h-full rounded-full " +
                          [
                            "",
                            "bg-rose-400",
                            "bg-orange-400",
                            "bg-slate-400",
                            "bg-teal-500",
                            "bg-emerald-600",
                          ][score]
                        }
                        style={{ width: (100 * rows.length) / (total || 1) + "%" }}
                      />
                    </span>
                    <span>
                      {rows.length} · {Math.round((100 * rows.length) / (total || 1))}%
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
