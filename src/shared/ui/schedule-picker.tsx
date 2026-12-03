import { useState } from "react"
import { format, isValid, parseISO } from "date-fns"
import { CalendarDays, ChevronDown, Clock } from "lucide-react"
import { formatDateKey } from "@/shared/lib/date"
import { getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { Button } from "./button"
import { Calendar } from "./calendar"
import { Input } from "./input"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"
import { cn } from "./utils"

const fieldClass =
  "h-[39px] w-full min-w-0 justify-between rounded-md border border-input bg-input-background px-2.5 tabular-nums"

export function DatePickerField({
  value,
  onChange,
  label,
  clearable = false,
  disabled,
  id,
  triggerText,
  className,
}: {
  value: string | null
  onChange: (value: string | null) => void
  label: string
  clearable?: boolean
  disabled?: boolean
  id?: string
  triggerText?: string
  className?: string
}) {
  const { t, language } = useLanguage()
  const locale = getDateLocale(language)
  const [open, setOpen] = useState(false)
  const [draftDate, setDraftDate] = useState("")
  const selected = value ? parseISO(value) : undefined
  const displayed = triggerText ?? (selected && isValid(selected) ? format(selected, "P", { locale }) : null)
  const parsedDraft = parseISO(draftDate)
  const validDraft = isValid(parsedDraft) && formatDateKey(parsedDraft) === draftDate
  const Icon = triggerText ? ChevronDown : CalendarDays
  function choose(date: Date | null) {
    onChange(date ? formatDateKey(date) : null)
    setOpen(false)
  }
  return (
    <Popover
      open={open}
      onOpenChange={next => {
        if (next) setDraftDate(value ?? "")
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          id={id}
          disabled={disabled}
          aria-label={displayed ? `${label} · ${displayed}` : label}
          className={cn(triggerText ? "" : fieldClass, !displayed && "text-muted-foreground", className)}
          data-schedule-date
        >
          <span className="truncate">{displayed ?? label}</span>
          <Icon size={16} aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto max-w-[calc(100vw-2rem)] border-border p-3"
        aria-label={label}
        data-schedule-calendar
      >
        <Calendar
          mode="single"
          locale={locale}
          weekStartsOn={1}
          selected={selected}
          labels={{
            labelPrevious: () => t("calendar.previousPeriod"),
            labelNext: () => t("calendar.nextPeriod"),
          }}
          defaultMonth={selected}
          onSelect={day => {
            if (day) choose(day)
          }}
          initialFocus
          className="p-0"
        />
        <div className="mt-2 flex gap-2">
          <Input
            type="text"
            aria-label={label}
            placeholder="YYYY-MM-DD"
            maxLength={10}
            value={draftDate}
            className="h-8 tabular-nums"
            data-schedule-date-input
            onChange={event => setDraftDate(event.target.value)}
            onKeyDown={event => {
              if (event.key !== "Enter") return
              event.preventDefault()
              if (validDraft) choose(parsedDraft)
            }}
          />
          <Button type="button" size="sm" disabled={!validDraft} onClick={() => choose(parsedDraft)}>
            {t("today.desktop.done")}
          </Button>
        </div>
        <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => choose(new Date())}>
            {t("common.today")}
          </Button>
          {clearable && value && (
            <Button type="button" variant="ghost" size="sm" onClick={() => choose(null)}>
              {t("common.clear")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"))
const minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"))
const isTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

export function TimePickerField({
  value,
  onChange,
  label,
  clearable = true,
  disabled,
  invalid,
  id,
}: {
  value: string | null
  onChange: (value: string | null) => void
  label: string
  clearable?: boolean
  disabled?: boolean
  invalid?: boolean
  id?: string
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [hour, minute] = (isTime(draft) ? draft : "09:00").split(":")
  function apply(next: string | null) {
    onChange(next)
    setOpen(false)
  }
  return (
    <Popover
      open={open}
      onOpenChange={next => {
        if (next) setDraft(value ?? "09:00")
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          id={id}
          disabled={disabled}
          aria-invalid={invalid}
          aria-label={`${label} · ${value ?? t("common.noTime")}`}
          className={cn(fieldClass, !value && "text-muted-foreground")}
          data-schedule-time
        >
          <span className="truncate">{value ?? t("common.noTime")}</span>
          <Clock size={16} aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 max-w-[calc(100vw-2rem)] space-y-3 border-border p-3"
        aria-label={label}
        data-schedule-clock
      >
        <label className="grid gap-1 text-meta font-semibold">
          {label}
          <Input
            type="text"
            inputMode="text"
            maxLength={5}
            placeholder="09:00"
            value={draft}
            className="tabular-nums"
            data-schedule-time-input
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key !== "Enter") return
              event.preventDefault()
              if (isTime(draft)) apply(draft)
            }}
          />
        </label>
        {[
          {
            label: t("schedule.hours"),
            list: hours,
            active: hour,
            select: (next: string) => setDraft(`${next}:${minute}`),
          },
          {
            label: t("schedule.minutes"),
            list: minutes,
            active: minute,
            select: (next: string) => setDraft(`${hour}:${next}`),
          },
        ].map(group => (
          <div key={group.label} role="group" aria-label={group.label}>
            <div className="mb-1 text-meta text-muted-foreground">{group.label}</div>
            <div className="grid grid-cols-6 gap-0.5">
              {group.list.map(option => (
                <Button
                  key={option}
                  type="button"
                  variant="ghost"
                  aria-pressed={option === group.active}
                  className="h-7 px-0 text-xs tabular-nums aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  onClick={() => group.select(option)}
                >
                  {option}
                </Button>
              ))}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
          {clearable && (
            <Button type="button" variant="ghost" size="sm" onClick={() => apply(null)}>
              {t("common.noTime")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            className="ml-auto"
            disabled={!isTime(draft)}
            onClick={() => apply(draft)}
          >
            {t("today.desktop.done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
