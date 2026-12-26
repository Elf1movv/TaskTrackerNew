import { useRef, useState } from "react"
import { useSearchParams } from "react-router"
import { format, parseISO, subDays } from "date-fns"
import { ChevronDown, Moon, Pencil, Plus, Sunrise, Trash2 } from "lucide-react"
import { type SleepEntry, type SleepInput, useSleep } from "@/entities/sleep"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { DatePickerField, TimePickerField } from "@/shared/ui/schedule-picker"
import { TrackerMoment } from "@/shared/ui/tracker-moment"
import { RatingFace, RatingPicker } from "@/shared/ui/rating-face"
import { Checkbox } from "@/shared/ui/checkbox"
import { Textarea } from "@/shared/ui/textarea"
import { NumberStepper } from "@/shared/ui/number-stepper"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/shared/ui/accordion"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/shared/ui/alert-dialog"
import { byDay, SleepAnalytics } from "@/widgets/sleep-analytics"
import { useLocalDay } from "@/shared/lib/date"

const panel = "rounded-2xl border border-card-border bg-card p-4 shadow-card"
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const local = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm")
const duration = (minutes: number) => Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0")

function useCopy() {
  const { language } = useLanguage()
  return (ru: string, en: string) => (language === "ru" ? ru : en)
}

function GoalForm({ sleep, disabled }: { sleep: ReturnType<typeof useSleep>; disabled: boolean }) {
  const t = useCopy()
  const goal = sleep.goalMinutes ?? 0
  const [hours, setHours] = useState<number | null>(Math.floor(goal / 60))
  const [minutes, setMinutes] = useState<number | null>(goal % 60)
  const total = (hours ?? 0) * 60 + (minutes ?? 0)
  return (
    <form
      className="grid max-w-xs gap-2 rounded-xl bg-muted/50 p-3 mb-3"
      onSubmit={event => {
        event.preventDefault()
        if (!disabled && total <= 1440) void sleep.setGoal(total || null)
      }}
    >
      <NumberStepper
        label={t("Часы", "Hours")}
        value={hours}
        min={0}
        max={24}
        busy={disabled}
        onChange={setHours}
      />
      <NumberStepper
        label={t("Минуты", "Minutes")}
        value={minutes}
        min={0}
        max={hours === 24 ? 0 : 59}
        busy={disabled}
        onChange={setMinutes}
      />
      {total > 1440 && <p role="alert">{t("Максимум 24 часа", "Maximum 24 hours")}</p>}
      <Button disabled={disabled || total > 1440 || total === goal}>{t("Сохранить", "Save")}</Button>
    </form>
  )
}

function nightStart(day: string, from: string, to: string) {
  return (from > to ? format(subDays(parseISO(day), 1), "yyyy-MM-dd") : day) + "T" + from
}

function EditSleep({
  selectedDay,
  entry: initialEntry,
  active,
  close,
  sleep,
}: {
  selectedDay: string
  entry?: SleepEntry
  active: boolean
  close: (savedDay?: string) => void
  sleep: ReturnType<typeof useSleep>
}) {
  const t = useCopy()
  // Keep the version the edit started from across focus refreshes.
  const [entry] = useState(initialEntry)
  const { create, update, busy, goalMinutes, error } = sleep
  const offline = useIsOffline()
  const defaultMinutes = Math.min(goalMinutes ?? 480, 20 * 60)
  const [initialEnd] = useState(() => {
    if (entry?.endAt) return local(new Date(entry.endAt))
    const now = local(new Date())
    if (entry) return now
    const day = selectedDay || now.slice(0, 10)
    return day + "T" + (day < now.slice(0, 10) || now.slice(11) > "07:00" ? "07:00" : now.slice(11))
  })
  const [start, setStart] = useState(() =>
    local(entry ? new Date(entry.startAt) : new Date(Date.parse(initialEnd) - defaultMinutes * 60000)),
  )
  const [end, setEnd] = useState(initialEnd)
  const drafts = useRef<Partial<Record<SleepInput["kind"], { start: string; end: string }>>>({})
  const [manual, setManual] = useState(!!entry)
  const [kind, setKind] = useState<SleepInput["kind"]>(entry?.kind ?? "main")
  const linked = !manual && kind === "main" && !active
  const day = end.slice(0, 10)
  const previous = subDays(parseISO(day), 1)
  const shortDate = (date: Date) =>
    date.toLocaleDateString(t("ru-RU", "en-GB"), { day: "numeric", month: "short" })
  const [now, setNow] = useState(() => Date.now())
  function changeNight(date: string, from: string, to: string) {
    setStart(nightStart(date, from, to))
    setEnd(date + "T" + to)
    setNow(Date.now())
  }
  const [quality, setQuality] = useState(entry?.quality ?? null)
  const [comment, setComment] = useState(entry?.comment ?? "")
  const [failed, setFailed] = useState(false)
  // Preserve seconds and original zones when only the rating or comment changes.
  function instant(value: string, original?: string | null) {
    return new Date(original && local(new Date(original)) === value ? original : value)
  }
  const a = instant(start, entry?.startAt)
  const b = instant(end, entry?.endAt)
  const minutes = Math.round((b.getTime() - a.getTime()) / 60000)
  const tooLong = !active && b.getTime() - a.getTime() > 20 * 60 * 60 * 1000
  const invalid =
    tooLong ||
    !(a.getTime() <= now) ||
    local(a) !== start ||
    (!active && (!(minutes > 0) || b.getTime() > now || local(b) !== end))
  const endZone = entry && b.getTime() === Date.parse(entry.endAt ?? "") ? entry.endZone : zone()
  const wakeDay = !active && !invalid ? b.toLocaleDateString("sv-SE", { timeZone: endZone }) : undefined
  async function save() {
    if (invalid || busy || offline) return
    const startAt = a.toISOString()
    const endAt = active ? null : b.toISOString()
    const data: SleepInput = {
      startAt,
      endAt,
      kind,
      quality,
      comment: comment.trim(),
      startZone: entry && startAt === entry.startAt ? entry.startZone : zone(),
      endZone,
    }
    if (await (entry ? update(entry, data) : create(data))) close(wakeDay)
    else setFailed(true)
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !busy) close()
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>
          {!entry
            ? t("Добавить сон", "Add sleep")
            : !active && !entry.endAt
              ? t("Пробуждение", "Wake up")
              : t("Изменить сон", "Edit sleep")}
        </DialogTitle>
        <DialogDescription>
          {t("Укажите фактическое время сна", "Enter actual sleep times")} · {zone()}
        </DialogDescription>
        <form
          className="grid min-w-0 gap-4"
          onChange={() => setNow(Date.now())}
          onSubmit={e => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="flex gap-2">
            {(["main", "nap"] as const).map(k => (
              <Button
                key={k}
                type="button"
                variant={kind === k ? "default" : "outline"}
                aria-pressed={kind === k}
                onClick={() => {
                  if (k === kind) return
                  if (!entry) {
                    drafts.current[kind] = { start, end }
                    const prior = drafts.current[k]
                    if (prior) {
                      setStart(prior.start)
                      setEnd(prior.end)
                      setKind(k)
                      return
                    }
                    const finish =
                      k === "nap"
                        ? day === local(new Date()).slice(0, 10)
                          ? local(new Date())
                          : day + "T14:00"
                        : day + initialEnd.slice(10)
                    setEnd(finish)
                    setStart(
                      local(new Date(Date.parse(finish) - (k === "nap" ? 30 : defaultMinutes) * 60000)),
                    )
                  }
                  setKind(k)
                }}
              >
                {k === "main" ? t("Основной", "Main") : t("Дневной", "Nap")}
              </Button>
            ))}
          </div>
          {!active && kind === "main" && (
            <div className="space-y-2">
              {linked && (
                <>
                  <p className="text-sm font-semibold">
                    {t("Ночь · выберите день пробуждения", "Night · select wake date")}
                  </p>
                  <DatePickerField
                    label={t("День пробуждения", "Wake date")}
                    value={day}
                    triggerText={shortDate(previous) + " → " + shortDate(parseISO(day))}
                    maxDate={local(new Date(now)).slice(0, 10)}
                    className="w-full justify-between"
                    onChange={date => {
                      if (date) changeNight(date, start.slice(11), end.slice(11))
                    }}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    {[start, end].map((value, i) => {
                      const label = i ? t("Проснулись", "Woke up") : t("Уснули", "Fell asleep")
                      return (
                        <div key={label} className="min-w-0 space-y-1">
                          <p className="text-xs text-muted-foreground">
                            {label} · {shortDate(parseISO(value.slice(0, 10)))}
                          </p>
                          <TimePickerField
                            label={label}
                            value={value.slice(11)}
                            clearable={false}
                            onChange={time => {
                              if (time) changeNight(day, i ? start.slice(11) : time, i ? time : end.slice(11))
                            }}
                          />
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (manual) changeNight(day, start.slice(11), end.slice(11))
                  setManual(!manual)
                }}
              >
                {manual
                  ? t("Выбрать ночь целиком", "Choose a night")
                  : t("Указать даты отдельно", "Set dates separately")}
              </Button>
            </div>
          )}
          {!linked && (
            <TrackerMoment
              label={t("Когда уснули", "Fell asleep")}
              value={start}
              onChange={next => {
                setStart(next)
                setNow(Date.now())
              }}
            />
          )}
          {!active && (
            <>
              {!linked && (
                <TrackerMoment
                  label={t("Пробуждение · день в истории", "Wake up · history date")}
                  value={end}
                  onChange={next => {
                    setEnd(next)
                    setNow(Date.now())
                  }}
                />
              )}
              {!invalid && (
                <p aria-live="polite" className="rounded-lg bg-muted p-3 text-sm">
                  {t("Продолжительность", "Duration")} · {duration(minutes)}
                  <br />
                  {t("В истории за", "In history for")}{" "}
                  {b.toLocaleDateString(t("ru-RU", "en-GB"), {
                    timeZone: endZone,
                    weekday: "short",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              )}
              <RatingPicker
                label={t("Качество сна", "Sleep quality")}
                value={quality}
                onChange={setQuality}
              />
            </>
          )}
          <label>
            {t("Комментарий", "Comment")}
            <Textarea maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} />
          </label>
          {tooLong && (
            <p role="alert">
              {t(
                "Сон не может длиться больше 20 часов. Проверьте даты и время.",
                "Sleep cannot exceed 20 hours. Check the dates and times.",
              )}
            </p>
          )}
          {invalid && !tooLong && (
            <p role="alert">
              {t(
                "Проверьте даты. Пробуждение должно быть позже начала. Будущее время недоступно.",
                "Check the dates. End must follow start. Future times are unavailable.",
              )}
            </p>
          )}
          {offline && error ? (
            <OfflineNotice>{error}</OfflineNotice>
          ) : (
            failed && error && <p role="alert">{error}</p>
          )}
          <Button disabled={busy || offline || invalid}>{t("Сохранить", "Save")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SleepPage() {
  const t = useCopy()
  const sleep = useSleep()
  const { entries, goalMinutes, loading, busy, error, refresh, create, remove, showToday, setShowToday } =
    sleep
  const [params, setParams] = useSearchParams()
  const [editor, setEditor] = useState<{ entry?: SleepEntry; active: boolean } | null>(null)
  const [deleting, setDeleting] = useState<SleepEntry | null>(null)
  const [day, setDay] = useState("")
  const today = useLocalDay()
  const summaryDay = day || today
  const night = byDay(entries).get(summaryDay)
  const [expanded, setExpanded] = useState(true)
  const [limit, setLimit] = useState(10)
  const history = useRef<HTMLElement>(null)
  const offline = useIsOffline()
  const disabled = busy || offline || loading || !sleep.loaded
  const running = entries.find(e => !e.endAt)
  const action = params.get("action")
  const modal =
    editor ??
    (action === "add"
      ? { active: false }
      : action === "finish" && running
        ? { entry: running, active: false }
        : null)
  const completed = entries
    .filter(
      e =>
        e.endAt && (!day || new Date(e.endAt).toLocaleDateString("sv-SE", { timeZone: e.endZone }) === day),
    )
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))
  function timestamp(iso: string, timeZone: string) {
    return new Date(iso).toLocaleString(t("ru-RU", "en-GB"), {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }
  function controls(entry: SleepEntry) {
    return (
      <div className="flex">
        <Button
          disabled={disabled}
          variant="ghost"
          size="icon"
          aria-label={t("Изменить", "Edit")}
          onClick={() => setEditor({ entry, active: !entry.endAt })}
        >
          <Pencil />
        </Button>
        <Button
          disabled={disabled}
          variant="ghost"
          size="icon"
          aria-label={t("Удалить", "Delete")}
          onClick={() => setDeleting(entry)}
        >
          <Trash2 />
        </Button>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-7xl space-y-3 px-4 pt-3 pb-10 md:px-6 md:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1>{t("Сон", "Sleep")}</h1>
        <Button disabled={disabled} variant="outline" onClick={() => setEditor({ active: false })}>
          <Plus />
          {t("Добавить сон", "Add sleep")}
        </Button>
      </div>
      {offline && error ? (
        <OfflineNotice>{error}</OfflineNotice>
      ) : error ? (
        <div role="alert">
          {error}{" "}
          <Button variant="outline" disabled={busy} onClick={() => void refresh()}>
            {t("Повторить", "Retry")}
          </Button>
        </div>
      ) : null}
      {loading && !entries.length ? (
        <p>{t("Загрузка…", "Loading…")}</p>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-[minmax(19rem,22rem)_1fr] lg:items-start">
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {running ? (
                  <>
                    <div>
                      <strong>{t("Сон начат", "Sleep started")}</strong>
                      <p>{timestamp(running.startAt, running.startZone)}</p>
                    </div>
                    {controls(running)}
                    <Button disabled={disabled} onClick={() => setEditor({ entry: running, active: false })}>
                      <Sunrise />
                      {t("Проснулся", "Wake up")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      disabled={disabled}
                      onClick={() =>
                        void create({
                          startAt: new Date().toISOString(),
                          endAt: null,
                          startZone: zone(),
                          endZone: zone(),
                          kind: "main",
                          quality: null,
                          comment: "",
                        })
                      }
                    >
                      <Moon />
                      {t("Ложусь спать", "Start sleep")}
                    </Button>
                    <span>
                      {t("Цель", "Goal")} · {goalMinutes ? duration(goalMinutes) : t("не задана", "not set")}
                    </span>
                  </>
                )}
              </div>
              <Accordion type="single" collapsible className="mt-2 border-t border-border">
                <AccordionItem value="goal">
                  <AccordionTrigger className="py-2 text-muted-foreground">
                    {t("Цель и отображение", "Goal and display")}
                  </AccordionTrigger>
                  <AccordionContent>
                    <GoalForm key={goalMinutes} sleep={sleep} disabled={disabled} />
                    <p className="mb-3 text-sm text-muted-foreground">
                      {t(
                        "0 ч 0 мин отключает цель основного сна.",
                        "0 h 0 min disables the main sleep goal.",
                      )}
                    </p>
                    <label className="flex min-h-8 items-center gap-2 text-sm">
                      <Checkbox checked={showToday} onCheckedChange={value => setShowToday(value === true)} />
                      {t("Показывать на «Сегодня»", "Show on Today")}
                    </label>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </section>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:min-h-28">
              {[
                [t("Основной", "Main"), night?.main ? duration(Math.round(night.main)) : "—"],
                [
                  t("До цели", "To goal"),
                  night?.goal ? duration(Math.max(0, Math.ceil(night.goal - night.main))) : "—",
                ],
                [
                  t("Качество", "Quality"),
                  night?.ratings.length
                    ? (night.ratings.reduce((a, b) => a + b, 0) / night.ratings.length).toLocaleString(
                        t("ru", "en"),
                        { maximumFractionDigits: 1 },
                      ) + " / 5"
                    : "—",
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className={panel + " flex flex-col justify-center last:col-span-2 sm:last:col-span-1"}
                >
                  <span className="text-xs text-muted-foreground">
                    {day || t("Сегодня", "Today")} · {label}
                  </span>
                  <strong className="mt-1 text-xl tabular-nums">{value}</strong>
                </div>
              ))}
            </div>
          </div>
          <SleepAnalytics
            entries={entries}
            onSelect={value => {
              setExpanded(true)
              setDay(value)
              setLimit(10)
              history.current?.scrollIntoView({ block: "start" })
            }}
          />
          <section className={panel + " scroll-mt-20"} ref={history}>
            <div className="flex items-center justify-between gap-2">
              <h2>
                {t("История сна", "Sleep history")} {day}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-controls="sleep-records"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t("Свернуть", "Collapse") : t("Развернуть", "Expand")} · {completed.length}
                <ChevronDown className={expanded ? "rotate-180" : ""} />
              </Button>
            </div>
            <div id="sleep-records" hidden={!expanded} className="mt-3 space-y-2">
              {night && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-muted p-3 text-sm tabular-nums">
                  <strong>{day ? t("За день", "Day total") : t("Сегодня", "Today")}</strong>
                  <span>
                    {t("Основной", "Main")} · {duration(Math.round(night.main))}
                  </span>
                  {night.goal != null && (
                    <span>
                      {night.main >= night.goal
                        ? t("Цель выполнена", "Goal met")
                        : t("До цели", "To goal") + " · " + duration(Math.ceil(night.goal - night.main))}
                    </span>
                  )}
                  <span>
                    {t("Дневной", "Nap")} · {duration(Math.round(night.nap))}
                  </span>
                  <span>
                    {t("Всего", "Total")} · {duration(Math.round(night.main + night.nap))}
                  </span>
                </div>
              )}
              {day && (
                <Button variant="outline" onClick={() => setDay("")}>
                  {t("Все дни", "All days")}
                </Button>
              )}
              {!completed.length && <p>{t("Нет завершённых записей", "No completed entries")}</p>}
              {completed.slice(0, limit).map(e => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-2 border-t border-border py-1.5 hover:bg-muted/30"
                >
                  <div className="grid min-w-0 flex-1 items-center gap-x-4 md:grid-cols-[1fr_auto]">
                    <strong className="text-sm tabular-nums md:order-2">
                      {e.kind === "main" ? t("Основной", "Main") : t("Дневной", "Nap")} ·{" "}
                      {duration(Math.round((Date.parse(e.endAt!) - Date.parse(e.startAt)) / 60000))}{" "}
                      {e.quality && (
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                          <RatingFace value={e.quality} />
                          {e.quality}/5
                        </span>
                      )}
                    </strong>
                    <p className="text-sm text-muted-foreground">
                      {timestamp(e.startAt, e.startZone)} — {timestamp(e.endAt!, e.endZone)}
                    </p>
                    {e.comment && (
                      <p className="whitespace-pre-wrap wrap-anywhere text-sm md:order-3 md:col-span-2">
                        {e.comment}
                      </p>
                    )}
                  </div>
                  {controls(e)}
                </div>
              ))}
              {completed.length > limit && (
                <Button variant="outline" onClick={() => setLimit(limit + 10)}>
                  {t("Показать ещё", "Show more")}
                </Button>
              )}
            </div>
          </section>
        </>
      )}
      {modal && sleep.loaded && (
        <EditSleep
          key={modal.entry?.id ?? "new"}
          sleep={sleep}
          selectedDay={day}
          {...modal}
          close={savedDay => {
            if (savedDay) setExpanded(true)
            if (day && savedDay && savedDay !== day) {
              setDay(savedDay)
              setLimit(10)
            }
            setEditor(null)
            if (action) setParams({}, { replace: true })
          }}
        />
      )}
      <AlertDialog
        open={!!deleting}
        onOpenChange={open => {
          if (!open) setDeleting(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t("Удалить запись сна?", "Delete sleep entry?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {deleting && timestamp(deleting.startAt, deleting.startZone)} ·{" "}
            {t("Это действие нельзя отменить.", "This cannot be undone.")}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Отмена", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={disabled}
              onClick={() => {
                if (deleting) void remove(deleting)
              }}
            >
              {t("Удалить", "Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
