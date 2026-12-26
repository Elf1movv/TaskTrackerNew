import { useAnalyticsPeriod } from "@/shared/ui/use-analytics-period"
import { useMemo } from "react"
import { eachDayOfInterval } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import { AnalyticsHeader, AnalyticsPlot, AnalyticsCalendar, AnalyticsPicker } from "@/shared/ui/analytics"
import type { SleepEntry } from "@/entities/sleep"
import { byDay, summarize } from "../lib/summary"
export function SleepAnalytics({
  entries,
  onSelect,
}: {
  entries: SleepEntry[]
  onSelect: (day: string) => void
}) {
  const state = useAnalyticsPeriod(true)
  const { today, period, view, language, ru, t, range, year, dateTitle, plot, width, month } = state
  const days = useMemo(() => byDay(entries), [entries])
  const getDays = (span: typeof range) =>
    eachDayOfInterval(span).flatMap(date => days.get(formatDateKey(date)) ?? [])
  const stats = summarize(getDays(range))
  const points = state.points.map(point => ({ ...point, ...summarize(getDays(point.span)) }))
  function select(day: string) {
    if (year) state.openMonth(day)
    else onSelect(day)
  }
  const duration = (n: number | null) =>
    n === null
      ? "—"
      : Math.floor(Math.round(n) / 60) + t(" ч ", " h ") + (Math.round(n) % 60) + t(" мин", " min")
  const score = (q: number | null) =>
    q === null ? "—" : q.toLocaleString(language, { maximumFractionDigits: 1 }) + " / 5"
  const rate = (s: typeof stats) => (s.goals ? s.hits + " / " + s.goals : "—")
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
  const single = period === "days"
  const clock = (iso: string, timeZone: string) =>
    new Date(iso).toLocaleTimeString(language, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    })
  const intervals =
    single && view === 1
      ? entries
          .filter(
            e =>
              e.kind === "main" &&
              e.endAt &&
              new Date(e.endAt).toLocaleDateString("sv-SE", { timeZone: e.endZone }) === points[0].key,
          )
          .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
      : []
  const detail = [
    [
      [t("Основной", "Main"), duration(stats.main)],
      [t("Дневной", "Nap"), duration(stats.nap)],
      [t("Всего", "Total"), duration(stats.total)],
    ],
    intervals.map((entry, i) => [
      t("Сон ", "Sleep ") + (i + 1),
      clock(entry.startAt, entry.startZone) + " → " + clock(entry.endAt!, entry.endZone),
    ]),
    [
      [t("Качество сна", "Sleep quality"), score(stats.quality)],
      [t("Оценок", "Ratings"), stats.ratings],
    ],
    [
      [t("Всего", "Total"), duration(stats.total)],
      [t("Цель", "Goal"), duration(stats.goal)],
      [t("Основной", "Main"), duration(stats.main)],
    ],
  ][view]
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
      "Часы. Основной сон — цвет темы, дневной — бирюзовый. Черта показывает цель основного сна.",
      "Hours. The theme color marks main sleep, teal is a nap. The mark shows the main sleep goal.",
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
    <section className="@container min-w-0 space-y-4 rounded-2xl border border-card-border bg-card p-4 shadow-card">
      <AnalyticsHeader
        state={state}
        views={views}
        compactHeader
        metrics={single || view === 0 ? [] : metrics}
        heading={t("Статистика сна", "Sleep statistics")}
      />
      {!stats.count && (
        <p className="text-center text-sm text-muted-foreground">
          {t("Нет завершённых записей за период", "No completed entries in this period")}
        </p>
      )}
      <div ref={plot} className="min-w-0 text-xs tabular-nums">
        {single ? (
          <button
            type="button"
            className="mx-auto flex w-full max-w-lg flex-wrap items-center justify-center gap-3 rounded-xl bg-muted/60 p-4 text-left hover:bg-muted"
            title={tip(points[0])}
            onClick={() => select(points[0].key)}
          >
            {detail.map(([label, value]) => (
              <span key={label} className="flex flex-1 flex-col gap-1">
                <span className="text-muted-foreground">{label}</span>
                <strong className="whitespace-nowrap text-base">{value}</strong>
              </span>
            ))}
            {view === 1 && !detail.length && t("Нет основного сна", "No main sleep")}
            {view === 3 && stats.goals > 0 && (
              <strong>{stats.hits ? t("Цель выполнена", "Goal met") : t("Ниже цели", "Below goal")}</strong>
            )}
            <span className="w-full text-center font-medium text-primary">
              {dateTitle(points[0].date)} · {t("К истории", "View history")} →
            </span>
          </button>
        ) : period === "weeks" && view === 0 ? (
          <div className="grid grid-cols-7 gap-1">
            {points.map(p => (
              <button
                type="button"
                className="grid min-w-0 justify-items-center gap-2 rounded-lg py-2 hover:bg-muted"
                key={p.key}
                title={tip(p)}
                aria-label={tip(p)}
                onClick={() => select(p.key)}
              >
                <span className="text-[11px] font-semibold">
                  {p.total === null
                    ? "—"
                    : Math.floor(Math.round(p.total) / 60) +
                      ":" +
                      String(Math.round(p.total) % 60).padStart(2, "0")}
                </span>
                <span className="flex h-32 w-full max-w-9 flex-col justify-end rounded-lg bg-muted/40">
                  <span
                    className={
                      "rounded-md " +
                      (p.key === today ? "bg-primary" : p.hits ? "bg-teal-500" : "bg-primary/45")
                    }
                    style={{ height: (100 * (p.total ?? 0)) / peak + "%" }}
                  />
                </span>
                <span className="text-xs text-muted-foreground">
                  {p.date.toLocaleDateString(language, { weekday: "short" })} {p.date.getDate()}
                </span>
              </button>
            ))}
          </div>
        ) : view === 3 ? (
          <AnalyticsCalendar
            state={state}
            points={points}
            select={select}
            tip={tip}
            color={p =>
              !p.count
                ? "!border-border"
                : !p.goals
                  ? "bg-muted"
                  : p.hits === p.goals
                    ? "bg-emerald-500/25"
                    : "bg-amber-500/25"
            }
            value={p =>
              year
                ? rate(p)
                : p.total !== null
                  ? Math.floor(Math.round(p.total) / 60) +
                    ":" +
                    String(Math.round(p.total) % 60).padStart(2, "0")
                  : ""
            }
          />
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
                              "absolute inset-y-0.5 rounded-md bg-primary " + (year ? "opacity-20" : "")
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
          <AnalyticsPlot axis={axis} points={quality ? points : []} column={column}>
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
                        className="rounded-t-md bg-primary"
                        style={{ height: (100 * ((p.total ?? 0) - (p.nap ?? 0))) / peak + "%" }}
                      />
                      <span
                        className="rounded-t-md bg-teal-500"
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
          </AnalyticsPlot>
        )}
      </div>
      {!single && view !== 3 && (month || compact) && (
        <AnalyticsPicker state={state} points={points} select={select} tip={tip} />
      )}
      {!single && view === 0 && (
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-sm">
          <span>{t("Среднее за период", "Period average")}</span>
          <strong>{duration(stats.total)}</strong>
        </div>
      )}
      {!single && (
        <p className="text-xs text-muted-foreground">
          {period === "weeks" && view === 0
            ? t(
                "Всего за день. Тёмный столбец — сегодня, бирюзовый — цель выполнена.",
                "Daily total. Today is highlighted, teal marks goal met.",
              )
            : captions[view]}{" "}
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
      )}
    </section>
  )
}
