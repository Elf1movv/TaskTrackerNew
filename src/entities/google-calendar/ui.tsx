import { addDays, eachDayOfInterval, endOfYear, format, parseISO, startOfDay, startOfYear } from "date-fns"
import { CalendarDays } from "lucide-react"
import { buildMonthGrid, buildWeekRange } from "@/shared/lib/calendarGrid"
import { useLanguage } from "@/shared/lib/i18n"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/shared/ui/dialog"
import { onDay, useGoogleCalendar, useMeetings, type Source } from "./model"

export function CalendarWarning() {
  const { language, t } = useLanguage()
  const settings = useGoogleCalendar()?.settings
  if (settings?.sources.some(s => s.id === settings.active && s.reconnect)) {
    return <p role="status" className="text-sm text-muted-foreground py-2">{t("gcal.reconnectHint")}</p>
  }
  return <p role="status" className="text-sm text-muted-foreground py-2">{language === "ru"
    ? "Google Календарь недоступен. Сохранённые встречи могут устареть."
    : "Google Calendar is unavailable. Saved events may be out of date."}</p>
}

export function MeetingRow({ item, source }: { item: NonNullable<ReturnType<typeof onDay>>; source: Source }) {
  const { language } = useLanguage()
  const ru = language === "ru"
  const title = item.title || (ru ? "Без названия" : "Untitled")
  const time = item.time ? item.time + " – " + item.until : ru ? "Весь день" : "All day"
  const label = "Google · " + source.name
  const fmt = new Intl.DateTimeFormat(language, { dateStyle: "medium", ...(item.time ? { timeStyle: "short" } : {}) })
  return (
    <Dialog>
      <DialogTrigger className="flex items-center w-full text-left gap-3 border-t border-border py-3 hover:bg-fill">
        <span className="w-16 shrink-0 text-sm font-bold tabular-nums">{item.time || time}
          {item.until && <small className="block font-normal text-muted-foreground">{item.until}</small>}
        </span>
        <span style={{ borderColor: source.color }} className="border-l-[3px] pl-2 min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
          <b>{title}</b><small className="block text-muted-foreground">{label}</small>
        </span>
        <CalendarDays size={16} aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="[overflow-wrap:anywhere]">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{label} · {ru ? "Только чтение" : "Read only"}</DialogDescription>
        <p>{fmt.format(parseISO(item.start))} – {fmt.format(new Date(+parseISO(item.end) - (item.time ? 0 : 1)))}</p>
      </DialogContent>
    </Dialog>
  )
}

export function CalendarMeetings({ view, anchor }: { view: string; anchor: Date }) {
  const days = view === "year" ? eachDayOfInterval({ start: startOfYear(anchor), end: endOfYear(anchor) })
    : view === "month" ? buildMonthGrid(anchor).map(d => d.date)
    : view === "week" ? buildWeekRange(anchor) : [anchor]
  const { events, source, stale } = useMeetings(days[0], days[days.length - 1])
  const { language } = useLanguage()
  if (!source || (!stale && !events.length)) return null
  const labels = new Intl.DateTimeFormat(language, { day: "numeric", month: "long" })
  const spans = events.map(event => ({ event, start: +parseISO(event.start), end: +parseISO(event.end) }))
  const groups = days.map(day => {
    const start = startOfDay(day)
    const end = addDays(start, 1)
    const rows = spans.filter(s => s.start < +end && s.end > +start)
      .map(s => onDay(s.event, day)).filter(e => e !== null)
    return { day, rows }
  }).filter(group => group.rows.length)
  if (!groups.length && !stale) return null
  return <section className="my-3 max-h-60 overflow-y-auto rounded-xl border border-border px-4 bg-card">
    {stale && <CalendarWarning />}
    {groups.map(({ day, rows }) => <div key={format(day, "yyyy-MM-dd")}>
      <h3 className="py-2 text-sm font-semibold">{labels.format(day)}</h3>
      {rows.map(item => <MeetingRow key={item.id} source={source} item={item} />)}
    </div>)}
  </section>
}
