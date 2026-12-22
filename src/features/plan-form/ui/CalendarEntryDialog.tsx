import { useState, type FormEvent } from "react"
import { usePlans, type CalendarPlan } from "@/entities/calendar-plan"
import { useReminders, type Reminder, type ReminderPriority } from "@/entities/reminder"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { minutesFromMidnight } from "@/shared/lib/timeOffset"
import { useLocalDay } from "@/shared/lib/date"
import { Checkbox } from "@/shared/ui/checkbox"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"
import { DatePickerField, TimePickerField } from "@/shared/ui/schedule-picker"
import { ConfirmAction } from "@/shared/ui/confirm-action"

export type CalendarEditableEntry =
  { kind: "plan"; record: CalendarPlan } | { kind: "reminder"; record: Reminder }

export function CalendarEntryDialog({
  date: initialDate,
  startTime = null,
  endTime = null,
  initialKind = "plan",
  entry,
  onClose,
}: {
  date: string
  startTime?: string | null
  endTime?: string | null
  initialKind?: "plan" | "reminder"
  entry?: CalendarEditableEntry
  onClose: () => void
}) {
  const { t } = useLanguage()
  const { addPlan, updatePlan, deletePlan } = usePlans()
  const { addReminder, updateReminder, deleteReminder } = useReminders()
  const offline = useIsOffline()
  const [existingPlan] = useState(() => entry?.kind === "plan" ? entry.record : undefined)
  const existingReminder = entry?.kind === "reminder" ? entry.record : undefined
  const today = useLocalDay()
  const [adjusted, setAdjusted] = useState(false)
  const [kind, setKind] = useState(entry?.kind ?? initialKind)
  const [title, setTitle] = useState(entry?.record.title ?? "")
  const [date, setDate] = useState(entry?.record.date ?? initialDate)
  const [time, setTime] = useState(entry?.record.time ?? startTime)
  const [end, setEnd] = useState(existingPlan?.endTime ?? endTime)
  const [description, setDescription] = useState(existingPlan?.description ?? "")
  const [completed, setCompleted] = useState(entry?.record.completed ?? false)
  const [priority, setPriority] = useState<ReminderPriority>(existingReminder?.priority ?? "normal")
  const [onHold, setOnHold] = useState(existingPlan?.onHold ?? false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const plan = kind === "plan"
  const readOnly = offline && !!existingReminder
  const maxDate = !entry && completed ? today : undefined
  function changeCompleted(checked: boolean) {
    setCompleted(checked)
    if (checked) setOnHold(false)
    const adjust = checked && !entry && date > today
    setAdjusted(adjust)
    if (adjust) setDate(today)
  }

  const invalidTime = plan && !onHold && !!end && (!time || end <= time)
  const titleKey = entry ? (plan ? "calendar.editPlan" : "calendar.editReminder") : "calendar.newEntry"

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readOnly || saving || invalidTime || !title.trim() || !date || (maxDate && date > maxDate)) return
    setSaving(true)
    setSaveFailed(false)
    const shared = { title: title.trim(), completed }
    let saved: boolean
    if (plan) {
      const fields = {
        ...shared,
        date: onHold ? null : date,
        time: onHold ? null : time,
        endTime: onHold ? null : end,
        description: description.trim() || null,
        durationMinutes:
          time && end && end > time
            ? minutesFromMidnight(end) - minutesFromMidnight(time)
            : (existingPlan?.durationMinutes ?? 60),
        onHold,
      }
      saved = existingPlan
        ? await new Promise<boolean>(resolve => updatePlan(existingPlan.id, fields, resolve, existingPlan))
        : await addPlan(fields)
    } else {
      const fields = { ...shared, date, time, priority }
      saved = existingReminder
        ? await new Promise<boolean>(resolve => updateReminder(existingReminder.id, fields, resolve))
        : await addReminder(fields)
    }
    if (saved) {
      onClose()
      return
    }
    setSaving(false)
    setSaveFailed(true)
  }

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !saving) onClose()
      }}
    >
      <DialogContent
        className="block max-md:flex max-md:flex-col max-md:gap-0 max-md:overflow-hidden rounded-[14px] border-border p-0 sm:max-w-[460px]"
        data-calendar-create={!entry || undefined}
        data-calendar-edit={entry?.kind}
      >
        <div className="flex shrink-0 min-h-[52px] items-center border-b border-border px-[15px] pr-12">
          <DialogTitle className="text-[17px] font-extrabold">{t(titleKey)}</DialogTitle>
          <DialogDescription className="sr-only">
            {t(entry ? titleKey : "calendar.entryType")}
          </DialogDescription>
        </div>
        <form className="md:space-y-3 md:p-[15px] max-md:flex max-md:min-h-0 max-md:flex-col" onSubmit={event => void save(event)}>
          <fieldset disabled={saving} className="min-w-0 space-y-3 max-md:min-h-0 max-md:overflow-y-auto max-md:p-[15px]">
            {!entry && (
              <div
                className="flex min-h-9 items-center gap-0.5 rounded-[9px] bg-fill p-1"
                role="group"
                aria-label={t("calendar.entryType")}
              >
                {(["plan", "reminder"] as const).map(type => (
                  <Button
                    key={type}
                    type="button"
                    variant="ghost"
                    aria-pressed={kind === type}
                    onClick={() => setKind(type)}
                    className="h-7 max-md:flex-1 rounded-lg px-2.5 text-xs font-bold text-muted-foreground aria-pressed:bg-seg aria-pressed:text-foreground aria-pressed:shadow-card"
                  >
                    {t(type === "plan" ? "calendar.typePlan" : "calendar.typeReminder")}
                  </Button>
                ))}
              </div>
            )}
            <fieldset disabled={readOnly} className="min-w-0 space-y-3">
            <label className="grid gap-1 text-[13px] font-bold">
              {t("goalForm.nameLabel")}
              <Input
                name="title"
                className="max-md:text-base"
                placeholder={entry ? t(plan ? "plans.placeholder" : "reminderForm.placeholder") : undefined}
                autoFocus
                required
                maxLength={500}
                value={title}
                onChange={event => setTitle(event.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 text-[13px] font-bold">
              {plan && (
                <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2">
                  <Checkbox
                    className="size-[19px] rounded-[5px]"
                    checked={onHold}
                    onCheckedChange={value => {
                      setOnHold(value === true)
                      if (value) setCompleted(false)
                      setAdjusted(false)
                    }}
                  />
                  {t("plans.hold")}
                </label>
              )}
              <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 only:col-span-2">
                <Checkbox
                  name="completed"
                  className="size-[19px] rounded-[5px]"
                  checked={completed}
                  onCheckedChange={value => changeCompleted(value === true)}
                />
                {t("calendar.entryCompleted")}
              </label>
            </div>
            {((plan && onHold) || maxDate) && (
              <p className="text-center text-[13px] text-muted-foreground" role="status">
                {plan && onHold
                  ? t("calendar.holdNote")
                  : t(adjusted ? "calendar.adjustedDate" : "calendar.completedDate")}
              </p>
            )}
            {(!plan || !onHold) && (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.15fr_1fr_1fr]">
                <div className="grid min-w-0 max-md:col-span-2 gap-1 text-[13px] font-bold">
                  <span>{t("calendar.entryDate")}</span>
                  <DatePickerField
                    value={date}
                    maxDate={maxDate}
                    label={t("calendar.entryDate")}
                    onChange={value => {
                      if (value) {
                        setAdjusted(false)
                        setDate(value)
                      }
                    }}
                  />
                </div>
                <div className="grid min-w-0 gap-1 text-[13px] font-bold">
                  <span>{t(plan ? "calendar.entryStart" : "calendar.entryTime")}</span>
                  <TimePickerField
                    value={time}
                    label={t(plan ? "calendar.entryStart" : "calendar.entryTime")}
                    onChange={value => {
                      setTime(value)
                      if (plan && !value) setEnd(null)
                    }}
                  />
                </div>
                {plan ? (
                  <div className="grid min-w-0 gap-1 text-[13px] font-bold">
                    <span>{t("taskForm.endTime")}</span>
                    <TimePickerField
                      value={end}
                      label={t("taskForm.endTime")}
                      invalid={invalidTime}
                      disabled={!time}
                      onChange={setEnd}
                    />
                  </div>
                ) : (
                  <label className="grid min-w-0 gap-1 text-[13px] font-bold">
                    {t("reminderForm.priority")}
                    <select
                      name="priority"
                      className="h-[39px] min-w-0 rounded-md border border-input bg-input-background px-2 text-sm"
                      value={priority}
                      onChange={event => setPriority(event.target.value as ReminderPriority)}
                    >
                      <option value="normal">{t("reminderForm.priorityNormal")}</option>
                      <option value="critical">{t("reminderForm.priorityCritical")}</option>
                    </select>
                  </label>
                )}
              </div>
            )}
            {plan && (
              <label className="grid gap-1 text-[13px] font-bold">
                {t("goalForm.descriptionLabel")}
                <Textarea
                  name="description"
                  maxLength={50000}
                  rows={3}
                  className="max-md:text-base min-h-[76px] resize-y [field-sizing:fixed]"
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                />
              </label>
            )}
            </fieldset>
          </fieldset>
          {invalidTime && (
            <p role="alert" className="text-sm text-destructive">
              {t("plans.invalidTime")}
            </p>
          )}
          {saveFailed && (
            <p role="alert" className="text-sm text-destructive">
              {t("calendar.saveFailed")}
            </p>
          )}
          {offline && !entry && !plan && <p className="text-sm text-muted-foreground">{t("offline.reminder")}</p>}
          {readOnly && <p className="text-sm text-muted-foreground">{t("offline.readOnly")}</p>}
          <div className="flex gap-2 max-md:shrink-0 max-md:border-t max-md:px-[15px] max-md:py-2.5">
            {entry && !readOnly && (
              <ConfirmAction
                title={t(plan ? "delete.planTitle" : "delete.reminderTitle")}
                description={
                  plan ? t("plans.deleteBody") : t("delete.reminderBody", { title: entry.record.title })
                }
                onConfirm={async () => {
                  if (plan) {
                    if (!(await deletePlan(entry.record.id, existingPlan))) return
                  } else deleteReminder(entry.record.id)
                  onClose()
                }}
              >
                <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={saving}>
                  {t("common.delete")}
                </Button>
              </ConfirmAction>
            )}
            <Button className="ml-auto" type="button" variant="ghost" disabled={saving} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              className="rounded-lg"
              disabled={readOnly || saving || invalidTime || !title.trim() || !date}
            >
              {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
