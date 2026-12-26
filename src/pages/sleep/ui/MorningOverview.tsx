import { parseISO } from "date-fns"
import { Moon, Sun, Sunrise, Target } from "lucide-react"
import type { morningData } from "./morning-data"
import { useLanguage } from "@/shared/lib/i18n"
import { RatingFace } from "@/shared/ui/rating-face"

import { SleepSky } from "./SleepSky"

type Data = ReturnType<typeof morningData>

export function MorningOverview({ data, today }: { data: Data; today: string }) {
  const { language } = useLanguage()
  const ru = language === "ru"
  const { date, night, times } = data
  const nap = data.napMinutes !== null
  const minutes = Math.round(data.napMinutes ?? night?.main ?? 0)
  const goal = nap ? null : night?.goal
  const duration = (m: number) =>
    Math.floor(m / 60) + (ru ? " ч " : " h ") + (m % 60) + (ru ? " мин" : " min")
  const label = parseISO(date).toLocaleDateString(language, {
    weekday: "short",
    day: "numeric",
    month: "long",
    ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
  })
  return (
    <section className="grid items-center gap-3 rounded-2xl border border-[#d6e3f2] bg-linear-to-br from-[#eef4fc] to-[#d1e4fa] p-5 text-[#1c3049] sm:grid-cols-[1.2fr_1fr] sm:p-7 dark:border-slate-700 dark:from-[#192b40] dark:to-[#233d5b] dark:text-slate-100">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
          <span>
            {date === today ? (ru ? "Сегодня" : "Today") : ru ? "Пробуждение" : "Wake date"} · {label}
          </span>
          {times && goal != null && (
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs text-teal-900">
              {night!.main >= goal
                ? ru
                  ? "Цель достигнута"
                  : "Goal reached"
                : (ru ? "До цели " : "To goal ") + duration(Math.ceil(goal - night!.main))}
            </span>
          )}
        </div>
        {times ? (
          <>
            <div className="text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
              {Math.floor(minutes / 60)} <span className="text-2xl">{ru ? "ч" : "h"}</span>{" "}
              {String(minutes % 60).padStart(2, "0")} <span className="text-2xl">{ru ? "мин" : "min"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-medium">
              {nap ? <Sun size={18} /> : <Moon size={18} />}
              {times.start} → {times.end}
              {times.count > 1 && (
                <span>
                  {ru ? "Интервалов" : "Intervals"} · {times.count}
                </span>
              )}
              {times.score != null && (
                <span className="inline-flex items-center gap-2">
                  <RatingFace value={times.score} />
                  {times.score} / 5
                </span>
              )}
            </div>
            {goal != null && (
              <div className="h-2 overflow-hidden rounded-full bg-slate-400/20">
                <div
                  className="h-full rounded-full bg-[#486fa6] dark:bg-blue-300"
                  style={{ width: Math.min(100, (night!.main / goal) * 100) + "%" }}
                />
              </div>
            )}
            <div className="flex justify-between gap-2 text-sm">
              <span>{nap ? (ru ? "Дневной сон" : "Nap") : ru ? "Основной сон" : "Main sleep"}</span>
              {nap && !!night?.main && (
                <strong>
                  {ru ? "Основной сон" : "Main sleep"} · {duration(Math.round(night.main))}
                </strong>
              )}
              {goal != null && (
                <strong>
                  {ru ? "Цель" : "Goal"} · {duration(goal)}
                </strong>
              )}
            </div>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">{ru ? "Нет завершённого сна" : "No completed sleep"}</h2>
            <p>
              {ru
                ? "Добавьте прошедшую ночь или отметьте начало сна перед сном."
                : "Log a past night or start tracking at bedtime."}
            </p>
          </>
        )}
      </div>
      <SleepSky nap={nap} ru={ru} />
    </section>
  )
}

export function WeeklySummary({ data }: { data: Data }) {
  const ru = useLanguage().language === "ru"
  return (
    <aside className="rounded-2xl border border-card-border bg-card p-5 shadow-card">
      <h2 className="mb-4 font-semibold">{ru ? "За последние 7 дней" : "Last 7 days"}</h2>
      {(
        [
          [Moon, ru ? "Уснули в среднем" : "Average bedtime", data.meanStart],
          [Sunrise, ru ? "Проснулись в среднем" : "Average wake time", data.meanEnd],
          [
            Target,
            ru ? "Достигли цели" : "Goal met",
            data.goals ? data.hits + (ru ? " из " : " of ") + data.goals : "—",
          ],
        ] as const
      ).map(([Icon, label, value]) => (
        <div
          key={label}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-4 text-sm"
        >
          <span className="flex items-center gap-2 text-muted-foreground">
            <Icon size={16} />
            {label}
          </span>
          <strong className="tabular-nums">{value}</strong>
        </div>
      ))}
    </aside>
  )
}
