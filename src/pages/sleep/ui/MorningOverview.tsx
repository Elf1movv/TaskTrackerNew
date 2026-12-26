import { parseISO } from "date-fns"
import { Moon, Sunrise, Target } from "lucide-react"
import type { morningData } from "./morning-data"
import { useLanguage } from "@/shared/lib/i18n"
import { RatingFace } from "@/shared/ui/rating-face"

function Moonrise() {
  return (
    <svg aria-hidden="true" className="mx-auto w-full max-h-36 sm:max-h-56" viewBox="0 0 400 225">
      <defs>
        <linearGradient id="sleep-sky" x2="0" y2="1">
          <stop stopColor="#446694" />
          <stop offset="1" stopColor="#91b5db" />
        </linearGradient>
        <clipPath id="sleep-window">
          <path d="M25 214a175 175 0 1 1 350 0Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#sleep-window)">
        <rect width="400" height="225" fill="url(#sleep-sky)" />
        <path d="M203 77a39 39 0 1 0 43 48 36 36 0 0 1-43-48" fill="#fff5da" />
        <circle cx="55" cy="50" r="2" fill="white" opacity=".8" />
        <circle cx="126" cy="79" r="1" fill="white" opacity=".8" />
        <circle cx="197" cy="108" r="1" fill="white" opacity=".8" />
        <circle cx="268" cy="137" r="1" fill="white" opacity=".8" />
        <circle cx="339" cy="166" r="2" fill="white" opacity=".8" />
        <circle cx="110" cy="75" r="1" fill="white" opacity=".8" />
        <circle cx="181" cy="104" r="1" fill="white" opacity=".8" />
        <circle cx="252" cy="133" r="1" fill="white" opacity=".8" />
        <circle cx="323" cy="162" r="2" fill="white" opacity=".8" />
        <circle cx="94" cy="71" r="1" fill="white" opacity=".8" />
        <circle cx="165" cy="100" r="1" fill="white" opacity=".8" />
        <circle cx="236" cy="129" r="1" fill="white" opacity=".8" />
        <circle cx="307" cy="158" r="2" fill="white" opacity=".8" />
        <circle cx="78" cy="67" r="1" fill="white" opacity=".8" />
        <circle cx="149" cy="96" r="1" fill="white" opacity=".8" />
        <circle cx="220" cy="125" r="1" fill="white" opacity=".8" />
        <circle cx="291" cy="154" r="2" fill="white" opacity=".8" />
        <circle cx="62" cy="63" r="1" fill="white" opacity=".8" />
        <circle cx="133" cy="92" r="1" fill="white" opacity=".8" />
        <circle cx="204" cy="121" r="1" fill="white" opacity=".8" />
        <circle cx="275" cy="150" r="2" fill="white" opacity=".8" />
        <circle cx="346" cy="59" r="1" fill="white" opacity=".8" />
        <circle cx="117" cy="88" r="1" fill="white" opacity=".8" />
        <circle cx="188" cy="117" r="1" fill="white" opacity=".8" />
        <circle cx="259" cy="146" r="2" fill="white" opacity=".8" />
        <circle cx="330" cy="55" r="1" fill="white" opacity=".8" />
        <circle cx="101" cy="84" r="1" fill="white" opacity=".8" />
        <circle cx="172" cy="113" r="1" fill="white" opacity=".8" />
        <path d="M0 130Q80 125 205 183T400 130V225H0" fill="#adc8e5" />
        <path d="M0 192Q190 205 278 165T400 158V225H0" fill="#7098c5" />
        <path d="M0 185Q90 150 220 193T400 160V225H0" fill="#35557f" />
        <path d="M0 204Q90 192 208 210T400 175V225H0" fill="#1e3c62" />
      </g>
    </svg>
  )
}

type Data = ReturnType<typeof morningData>

export function MorningOverview({ data, today }: { data: Data; today: string }) {
  const { language } = useLanguage()
  const ru = language === "ru"
  const { date, night, times } = data
  const minutes = Math.round(night?.main ?? 0)
  const goal = night?.goal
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
              <Moon size={18} />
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
              <span>{ru ? "Основной сон" : "Main sleep"}</span>
              {goal != null && (
                <strong>
                  {ru ? "Цель" : "Goal"} · {duration(goal)}
                </strong>
              )}
            </div>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">
              {ru ? "Нет записи основного сна" : "No main sleep recorded"}
            </h2>
            <p>
              {ru
                ? "Добавьте прошедшую ночь или отметьте начало сна перед сном."
                : "Log a past night or start tracking at bedtime."}
            </p>
          </>
        )}
      </div>
      <Moonrise />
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
