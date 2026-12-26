import { Link } from "react-router"
import { parseISO, subDays } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import { byDay } from "@/widgets/sleep-analytics"
import { Moon } from "lucide-react"
import type { useSleep } from "@/entities/sleep"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"

export function TodaySleep({ sleep, desktop }: { sleep: ReturnType<typeof useSleep>; desktop?: boolean }) {
  const { language, t } = useLanguage()
  const ru = language === "ru"
  const offline = useIsOffline()
  const active = sleep.entries.find(entry => !entry.endAt)
  const today = sleep.today ?? formatDateKey(new Date())
  const days = byDay(sleep.entries)
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = subDays(parseISO(today), 6 - index)
    const night = days.get(formatDateKey(date))
    const minutes = night ? Math.round(night.main + night.nap) : 0
    const value = night ? Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0") : "—"
    return { date, minutes, value, met: night?.goal != null && night.main >= night.goal }
  })
  const peak = Math.max(480, ...week.map(d => d.minutes))
  const main = sleep.entries.filter(
    entry =>
      entry.kind === "main" &&
      entry.endAt &&
      new Date(entry.endAt).toLocaleDateString("sv-SE", { timeZone: entry.endZone }) === today,
  )
  const goal = main[0]?.goalMinutes
  const mainMinutes = main.reduce(
    (sum, entry) => sum + (Date.parse(entry.endAt!) - Date.parse(entry.startAt)) / 60000,
    0,
  )
  const rating = main[0]?.quality
  const total = week[6].minutes
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <section
      className={desktop ? "@container rounded-xl border border-card-border bg-card p-4 shadow-card" : "p-3"}
    >
      <div className="grid min-w-0 grid-cols-1 items-center gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link className="flex items-center gap-2 font-semibold text-primary" to="/sleep">
              {desktop && <Moon size={18} />}
              {desktop ? t("nav.sleep") : ru ? "История сна" : "Sleep history"} ›
            </Link>
            {total > 0 && (
              <strong className="tabular-nums">
                {Math.floor(total / 60)} {ru ? "ч" : "h"} {total % 60} {ru ? "мин" : "min"}
              </strong>
            )}
          </div>
          {main.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                {ru ? "Основной" : "Main"} · {Math.floor(Math.round(mainMinutes) / 60)}:
                {String(Math.round(mainMinutes) % 60).padStart(2, "0")}
              </span>
              {rating && (
                <span>
                  {ru ? "Оценка" : "Rating"} {rating}/5
                </span>
              )}
              {goal && (
                <span>
                  {ru ? "Цель" : "Goal"} · {Math.floor((100 * mainMinutes) / goal)}%
                </span>
              )}
            </div>
          )}
          {offline ? (
            <OfflineNotice>{sleep.error}</OfflineNotice>
          ) : (
            sleep.error && (
              <p role="alert" className="mt-2 text-sm">
                {sleep.error}
              </p>
            )
          )}
          {sleep.loading ? (
            <p>{ru ? "Загрузка…" : "Loading…"}</p>
          ) : (
            !offline &&
            sleep.loaded && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {active ? (
                  <>
                    <span>
                      {ru ? "Начало" : "Started"} ·{" "}
                      {new Date(active.startAt).toLocaleTimeString(language, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <Button asChild size="sm">
                      <Link to="/sleep?action=finish">{ru ? "Проснулся" : "Wake up"}</Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      disabled={sleep.busy}
                      onClick={() =>
                        void sleep.create({
                          startAt: new Date().toISOString(),
                          endAt: null,
                          startZone: zone,
                          endZone: zone,
                          kind: "main",
                          quality: null,
                          comment: "",
                        })
                      }
                    >
                      {ru ? "Ложусь спать" : "Start sleep"}
                    </Button>
                    <Link className="text-sm font-medium text-primary" to="/sleep?action=add">
                      {ru ? "Добавить сон" : "Add sleep"}
                    </Link>
                  </>
                )}
              </div>
            )
          )}
        </div>
        <Link
          to="/sleep"
          className={
            "grid grid-cols-7 rounded-xl bg-muted/50 px-1 text-center tabular-nums " +
            (desktop ? "gap-0.5 py-2 text-[10px] @min-[270px]:text-[11px]" : "gap-1 py-3 text-[11px]")
          }
          aria-label={
            (ru ? "Сон за семь дней. " : "Seven days of sleep. ") +
            week.map(d => d.date.toLocaleDateString(language) + " " + d.value).join(", ")
          }
        >
          {week.map(({ date, minutes, value, met }, i) => (
            <span key={formatDateKey(date)} className="flex min-w-0 flex-col items-center gap-1">
              <span
                className={
                  "flex w-full flex-col items-center justify-end gap-1 " + (desktop ? "h-16" : "h-20")
                }
              >
                {value}
                <span
                  className={
                    "w-2/3 max-w-7 rounded-md " +
                    (!minutes ? "bg-border" : i === 6 ? "bg-primary" : met ? "bg-teal-500" : "bg-primary/40")
                  }
                  style={{ height: Math.max(2, ((desktop ? 44 : 58) * minutes) / peak) }}
                />
              </span>
              <span className={i === 6 ? "font-bold" : "text-muted-foreground"}>
                {date.toLocaleDateString(language, { weekday: "short" })}
              </span>
            </span>
          ))}
        </Link>
      </div>
    </section>
  )
}
