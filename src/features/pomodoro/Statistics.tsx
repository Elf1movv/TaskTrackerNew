import { useEffect, useMemo, useState } from "react"
import { subDays, parseISO } from "date-fns"
import { formatDateKey, useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { type Group, type Focus, summarize, type Period } from "./history"
import { fetchHistory } from "./usePomodoro"
import type { Catalog } from "./useTargets"

export function Statistics({
  userId,
  catalog,
  version,
}: {
  userId: string
  catalog: Catalog
  version: number
}) {
  const { t, language } = useLanguage()
  const [period, setPeriod] = useState<Period>("today")
  const [selected, setSelected] = useState("")
  const day = useLocalDay()
  const [rows, setRows] = useState<Focus[] | null>([])
  useEffect(() => {
    const abort = new AbortController()
    void fetchHistory(userId, formatDateKey(subDays(parseISO(day), 31)), day, abort.signal)
      .then(result => {
        if (!abort.signal.aborted) setRows(result)
      })
      .catch(() => {
        if (!abort.signal.aborted) setRows(null)
      })
    return () => abort.abort()
  }, [day, userId, version])
  const unavailable = rows === null
  const summary = useMemo(() => summarize(rows ?? [], period, parseISO(day)), [rows, day, period])
  const { total, groups, days, completed, interrupted } = summary
  const peak = Math.max(1, ...days.map(d => d.elapsed))
  const highlight =
    days.find(d => formatDateKey(d.day) === selected) ??
    days.reduce((a, b) => (a.elapsed >= b.elapsed ? a : b))
  const dateLabel = (date: Date) => date.toLocaleDateString(language, { day: "numeric", month: "short" })
  function time(ms: number) {
    const minutes = Math.floor(ms / 60000)
    if (ms > 0 && !minutes) return t("pomo.seconds", { value: Math.floor(ms / 1000) })
    const hours = Math.floor(minutes / 60)
    const part = t("pomo.minutes", { value: minutes % 60 })
    return hours ? t("pomo.hours", { value: hours }) + (minutes % 60 ? " " + part : "") : part
  }
  function details(group: Group) {
    if (!group.children.size) return null
    return (
      <div className="mt-2 space-y-1.5 border-l pl-3 text-xs text-muted-foreground">
        {group.direct > 0 && (
          <div className="flex justify-between gap-2">
            <span>{t("pomo.direct")}</span>
            <span className="shrink-0">{time(group.direct)}</span>
          </div>
        )}
        {[...group.children].map(([key, child]) => (
          <div key={key}>
            <div className="flex justify-between gap-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {catalog.find(child)?.title ?? t("pomo.unavailable")}
              </span>
              <span className="shrink-0 tabular-nums">{time(child.elapsed)}</span>
            </div>
            {details(child)}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-3 gap-1">
        {(["today", "week", "month"] as const).map(value => (
          <button
            key={value}
            type="button"
            className="min-h-10 rounded-lg text-sm font-bold text-muted-foreground aria-pressed:bg-primary-soft aria-pressed:text-primary"
            aria-pressed={period === value}
            onClick={() => {
              setPeriod(value)
              setSelected("")
            }}
          >
            {t(`pomo.period.${value}`)}
          </button>
        ))}
      </div>
      {unavailable && (
        <p role="alert" className="text-sm text-destructive">
          {t("pomo.historyError")}
        </p>
      )}
      {total > 0 ? (
        <>
          <section className="space-y-2 rounded-xl bg-fill p-3">
            <p className="text-xs font-semibold text-muted-foreground">{t("pomo.focusTime")}</p>
            <strong className="block text-3xl tabular-nums">{time(total)}</strong>
            <div className="flex flex-wrap justify-between gap-1 text-xs">
              <span>
                {t("pomo.completed")} <b>{completed}</b>
              </span>
              <span>
                {t("pomo.interrupted")} <b>{interrupted}</b>
              </span>
            </div>
          </section>
          {period !== "today" && (
            <section>
              <div className="flex h-24 items-end gap-0.5">
                {days.map(({ day: date, elapsed }) => {
                  const key = formatDateKey(date)
                  const active = highlight.day === date
                  const label = dateLabel(date) + " · " + time(elapsed)
                  return (
                    <button
                      type="button"
                      key={key}
                      aria-label={label}
                      title={label}
                      aria-pressed={active}
                      onClick={() => setSelected(key)}
                      className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                    >
                      <span className="flex w-full flex-1 items-end justify-center">
                        <span
                          className={"w-full max-w-6 rounded-sm " + (active ? "bg-primary" : "bg-primary/35")}
                          style={{ height: Math.max(3, (elapsed / peak) * 100) + "%" }}
                        />
                      </span>
                      {period === "week" && (
                        <span className="text-xs">
                          {date.toLocaleDateString(language, { weekday: "short" })}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-center text-xs text-muted-foreground" aria-live="polite">
                {dateLabel(highlight.day)} · {time(highlight.elapsed)}
              </p>
            </section>
          )}
          <section className="space-y-3">
            <h3 className="text-sm font-bold">{t("pomo.distribution")}</h3>
            {groups.map(group => {
              const { section, itemId, elapsed } = group
              const title = itemId ? (catalog.find(group)?.title ?? t("pomo.unavailable")) : t("pomo.none")
              const percent = (100 * elapsed) / total
              return (
                <div key={section + ":" + itemId}>
                  <div className="flex items-start justify-between gap-2 text-sm">
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{title}</span>
                    <span className="shrink-0 tabular-nums">{time(elapsed)}</span>
                  </div>
                  <div className="my-1 h-1.5 overflow-hidden rounded-full bg-fill">
                    <div className="h-full rounded-full bg-primary" style={{ width: percent + "%" }} />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{itemId ? t(section === "today" ? "notes.title" : `nav.${section}`) : ""}</span>
                    <span>{Math.round(percent)}%</span>
                  </div>
                  {details(group)}
                </div>
              )
            })}
          </section>
        </>
      ) : (
        !unavailable && <p className="py-6 text-center text-sm text-muted-foreground">{t("pomo.empty")}</p>
      )}
      <p className="border-t pt-3 text-xs text-muted-foreground">{t("pomo.historyNote")}</p>
    </div>
  )
}
