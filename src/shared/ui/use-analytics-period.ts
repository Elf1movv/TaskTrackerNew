import { useEffect, useRef, useState } from "react"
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

import { formatDateKey, useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"

export const periods = ["days", "weeks", "months", "years"] as const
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

export function useAnalyticsPeriod(rollingWeek = false) {
  const today = useLocalDay()
  const [anchor, setAnchor] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>("weeks")
  const [view, setView] = useState(0)
  const { language } = useLanguage()
  const ru = language === "ru"
  const t = (a: string, b: string) => (ru ? a : b)
  const anchorDate = parseISO(anchor ?? today)
  const rolling = rollingWeek && period === "weeks"
  const range = rolling
    ? { start: add(anchorDate, { days: -6 }), end: anchorDate }
    : bounds(anchorDate, period)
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
  const points = (year ? eachMonthOfInterval(range) : eachDayOfInterval(range)).map(date => {
    const key = formatDateKey(date)
    const label = year
      ? fmt(date, { month: "short" })
      : period === "months"
        ? String(date.getDate())
        : fmt(date, { weekday: "short", day: "numeric" })
    return { key, label, date, span: bounds(date, year ? "months" : "days") }
  })
  function shift(step: number) {
    const target = formatDateKey(add(rolling ? range.end : range.start, { [period]: step }))
    setAnchor(target >= today ? null : target)
  }
  function openMonth(day: string) {
    setPeriod("months")
    setAnchor(day)
  }
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(240)
  useEffect(() => {
    if (!plot.current || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current)
    return () => observer.disconnect()
  }, [])
  const month = period === "months"
  return {
    today,
    view,
    setView,
    language,
    ru,
    t,
    range,
    year,
    dateTitle,
    title,
    points,
    period,
    setPeriod,
    shift,
    openMonth,
    plot,
    width,
    month,
  }
}
