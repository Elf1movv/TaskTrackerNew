import { useRef, useState } from "react"
import { useSearchParams } from "react-router"
import { format } from "date-fns"
import { Angry, Frown, Laugh, Meh, Moon, Pencil, Plus, Smile, Sunrise, Trash2 } from "lucide-react"
import { type SleepEntry, type SleepInput, useSleep } from "@/entities/sleep"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { DatePickerField, TimePickerField } from "@/shared/ui/schedule-picker"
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
import { SleepAnalytics } from "@/widgets/sleep-analytics"

const faces = [Angry, Frown, Meh, Smile, Laugh]

function SleepRating({ value }: { value: number }) {
  const Icon = faces[value - 1]
  return <Icon className="inline-block size-5 align-middle" strokeWidth={1.75} aria-hidden />
}
const panel = "rounded-xl border border-border bg-card p-4 md:p-5 space-y-4"
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const local = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm")
const duration = (minutes: number) => Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0")

function useCopy() {
  const { language } = useLanguage()
  return (ru: string, en: string) => (language === "ru" ? ru : en)
}

function SleepMoment({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [date, time] = value.split("T")
  const { t } = useLanguage()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2">
        <DatePickerField
          label={label + " · " + t("calendar.entryDate")}
          value={date}
          maxDate={format(new Date(), "yyyy-MM-dd")}
          onChange={next => {
            if (next) onChange(next + "T" + time)
          }}
        />
        <TimePickerField
          label={label + " · " + t("calendar.entryTime")}
          value={time}
          clearable={false}
          onChange={next => {
            if (next) onChange(date + "T" + next)
          }}
        />
      </div>
    </fieldset>
  )
}

function GoalForm({ sleep, disabled }: { sleep: ReturnType<typeof useSleep>; disabled: boolean }) {
  const t = useCopy()
  const goal = sleep.goalMinutes ?? 0
  const [hours, setHours] = useState<number | null>(Math.floor(goal / 60))
  const [minutes, setMinutes] = useState<number | null>(goal % 60)
  const total = (hours ?? 0) * 60 + (minutes ?? 0)
  return (
    <form
      className="grid max-w-sm gap-2 py-2"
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

function EditSleep({
  entry: initialEntry,
  active,
  close,
  sleep,
}: {
  entry?: SleepEntry
  active: boolean
  close: () => void
  sleep: ReturnType<typeof useSleep>
}) {
  const t = useCopy()
  // Keep the version the edit started from across focus refreshes.
  const [entry] = useState(initialEntry)
  const { create, update, busy, goalMinutes, error } = sleep
  const offline = useIsOffline()
  const [start, setStart] = useState(() =>
    local(entry ? new Date(entry.startAt) : new Date(Date.now() - (goalMinutes ?? 480) * 60000)),
  )
  const [end, setEnd] = useState(() => local(entry?.endAt ? new Date(entry.endAt) : new Date()))
  const [kind, setKind] = useState<SleepInput["kind"]>(entry?.kind ?? "main")
  const [quality, setQuality] = useState(entry?.quality ?? null)
  const [comment, setComment] = useState(entry?.comment ?? "")
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // Preserve seconds and original zones when only the rating or comment changes.
  function instant(value: string, original?: string | null) {
    return new Date(original && local(new Date(original)) === value ? original : value)
  }
  const a = instant(start, entry?.startAt)
  const b = instant(end, entry?.endAt)
  const minutes = Math.round((b.getTime() - a.getTime()) / 60000)
  const invalid =
    !(a.getTime() <= now) ||
    local(a) !== start ||
    (!active && (!(minutes > 0) || b.getTime() > now || local(b) !== end))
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
      endZone: entry && endAt === entry.endAt ? entry.endZone : zone(),
    }
    if (await (entry ? update(entry, data) : create(data))) close()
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
                onClick={() => setKind(k)}
              >
                {k === "main" ? t("Основной", "Main") : t("Дневной", "Nap")}
              </Button>
            ))}
          </div>
          <SleepMoment
            label={t("Начало", "Start")}
            value={start}
            onChange={next => {
              setStart(next)
              setNow(Date.now())
            }}
          />
          {!active && (
            <>
              <SleepMoment
                label={t("Пробуждение", "End")}
                value={end}
                onChange={next => {
                  setEnd(next)
                  setNow(Date.now())
                }}
              />
              {!invalid && (
                <p>
                  {t("Продолжительность", "Duration")} · {duration(minutes)}
                </p>
              )}
              <fieldset>
                <legend>{t("Качество сна", "Sleep quality")}</legend>
                <div className="flex justify-between">
                  {faces.map((_, i) => (
                    <Button
                      key={i}
                      type="button"
                      variant={quality === i + 1 ? "default" : "ghost"}
                      size="icon"
                      className="size-11"
                      aria-label={t("Оценка ", "Rating ") + (i + 1) + "/5"}
                      aria-pressed={quality === i + 1}
                      onClick={() => setQuality(quality === i + 1 ? null : i + 1)}
                    >
                      <SleepRating value={i + 1} />
                    </Button>
                  ))}
                </div>
              </fieldset>
            </>
          )}
          <label>
            {t("Комментарий", "Comment")}
            <Textarea maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} />
          </label>
          {invalid && (
            <p role="alert">
              {t(
                "Проверьте даты. Пробуждение должно быть позже начала. Будущее время недоступно.",
                "Check the dates. End must follow start. Future times are unavailable.",
              )}
            </p>
          )}
          {failed && error && <p role="alert">{error}</p>}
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
      {error && (
        <div role="alert">
          {error}{" "}
          <Button variant="outline" disabled={busy} onClick={() => void refresh()}>
            {t("Повторить", "Retry")}
          </Button>
        </div>
      )}
      {loading && !entries.length ? (
        <p>{t("Загрузка…", "Loading…")}</p>
      ) : (
        <>
          <section className="rounded-xl border border-border bg-card px-4 py-2">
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
            <Accordion type="single" collapsible>
              <AccordionItem value="goal">
                <AccordionTrigger className="py-2 text-muted-foreground">
                  {t("Цель и отображение", "Goal and display")}
                </AccordionTrigger>
                <AccordionContent>
                  <GoalForm key={goalMinutes} sleep={sleep} disabled={disabled} />
                  <p className="mb-3 text-sm text-muted-foreground">
                    {t("0 ч 0 мин отключает цель основного сна.", "0 h 0 min disables the main sleep goal.")}
                  </p>
                  <label className="flex min-h-8 items-center gap-2 text-sm">
                    <Checkbox checked={showToday} onCheckedChange={value => setShowToday(value === true)} />
                    {t("Показывать на «Сегодня»", "Show on Today")}
                  </label>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </section>
          <SleepAnalytics
            entries={entries}
            onSelect={value => {
              setDay(value)
              setLimit(10)
              history.current?.scrollIntoView({ block: "start" })
            }}
          />
          <section className={panel + " scroll-mt-20"} ref={history}>
            <h2>
              {t("История сна", "Sleep history")} {day}
            </h2>
            {day && (
              <Button variant="outline" onClick={() => setDay("")}>
                {t("Все дни", "All days")}
              </Button>
            )}
            {!completed.length && <p>{t("Нет завершённых записей", "No completed entries")}</p>}
            {completed.slice(0, limit).map(e => (
              <div key={e.id} className="flex items-start justify-between gap-2 border-t pt-3">
                <div className="min-w-0">
                  <strong>
                    {e.kind === "main" ? t("Основной", "Main") : t("Дневной", "Nap")} ·{" "}
                    {duration(Math.round((Date.parse(e.endAt!) - Date.parse(e.startAt)) / 60000))}{" "}
                    {e.quality && (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                        <SleepRating value={e.quality} />
                        {e.quality}/5
                      </span>
                    )}
                  </strong>
                  <p className="text-sm text-muted-foreground">
                    {timestamp(e.startAt, e.startZone)} — {timestamp(e.endAt!, e.endZone)}
                  </p>
                  <p className="whitespace-pre-wrap wrap-anywhere">{e.comment}</p>
                </div>
                {controls(e)}
              </div>
            ))}
            {completed.length > limit && (
              <Button variant="outline" onClick={() => setLimit(limit + 10)}>
                {t("Показать ещё", "Show more")}
              </Button>
            )}
          </section>
        </>
      )}
      {modal && sleep.loaded && (
        <EditSleep
          key={modal.entry?.id ?? "new"}
          sleep={sleep}
          {...modal}
          close={() => {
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
