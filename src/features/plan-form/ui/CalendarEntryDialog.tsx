import { useState, type FormEvent } from "react"
import { usePlans, type CalendarPlan } from "@/entities/calendar-plan"
import { useReminders, type Reminder, type ReminderPriority } from "@/entities/reminder"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { minutesFromMidnight } from "@/shared/lib/timeOffset"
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
  const existingPlan = entry?.kind === "plan" ? entry.record : undefined
  const existingReminder = entry?.kind === "reminder" ? entry.record : undefined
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
  const invalidTime = plan && !onHold && !!end && (!time || end <= time)
  const titleKey = entry ? (plan ? "calendar.editPlan" : "calendar.editReminder") : "calendar.newEntry"

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (offline || saving || invalidTime || !title.trim() || !date) return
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
        ? await new Promise<boolean>(resolve => updatePlan(existingPlan.id, fields, resolve))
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
        className="block rounded-[14px] border-border p-0 sm:max-w-[460px]"
        data-calendar-create={!entry || undefined}
        data-calendar-edit={entry?.kind}
      >
        <div className="flex min-h-[52px] items-center border-b border-border px-[15px] pr-12">
          <DialogTitle className="text-[17px] font-extrabold">{t(titleKey)}</DialogTitle>
          <DialogDescription className="sr-only">
            {t(entry ? titleKey : "calendar.entryType")}
          </DialogDescription>
        </div>
        <form className="space-y-3 p-[15px]" onSubmit={event => void save(event)}>
          <fieldset disabled={saving || offline} className="min-w-0 space-y-3">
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
                    className="h-7 rounded-lg px-2.5 text-xs font-bold text-muted-foreground aria-pressed:bg-seg aria-pressed:text-foreground aria-pressed:shadow-card"
                  >
                    {t(type === "plan" ? "calendar.typePlan" : "calendar.typeReminder")}
                  </Button>
                ))}
              </div>
            )}
            <label className="grid gap-1 text-[13px] font-bold">
              {t("goalForm.nameLabel")}
              <Input
                name="title"
                placeholder={entry ? t(plan ? "plans.placeholder" : "reminderForm.placeholder") : undefined}
                autoFocus
                required
                maxLength={500}
                value={title}
                onChange={event => setTitle(event.target.value)}
              />
            </label>
            {existingPlan && (
              <Button
                type="button"
                size="sm"
                variant={onHold ? "default" : "outline"}
                aria-pressed={onHold}
                onClick={() => setOnHold(value => !value)}
              >
                {t("plans.hold")}
              </Button>
            )}
            {!onHold && (
              <div className="grid grid-cols-[1.15fr_1fr_1fr] gap-2">
                <div className="grid min-w-0 gap-1 text-[13px] font-bold">
                  <span>{t("calendar.entryDate")}</span>
                  <DatePickerField
                    value={date}
                    label={t("calendar.entryDate")}
                    onChange={value => {
                      if (value) setDate(value)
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
                  rows={3}
                  className="min-h-[76px] resize-y [field-sizing:fixed]"
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                />
              </label>
            )}
            <label className="flex w-fit items-center gap-1.5 text-[13px] font-bold">
              <input
                type="checkbox"
                name="completed"
                className="size-3.5 accent-primary"
                checked={completed}
                onChange={event => setCompleted(event.target.checked)}
              />
              {t("calendar.entryCompleted")}
            </label>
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
          {offline && <p className="text-sm text-muted-foreground">{t("offline.readOnly")}</p>}
          <div className="flex gap-2">
            {entry && !offline && (
              <ConfirmAction
                title={t(plan ? "delete.planTitle" : "delete.reminderTitle")}
                description={
                  plan ? t("plans.deleteBody") : t("delete.reminderBody", { title: entry.record.title })
                }
                onConfirm={() => {
                  if (plan) deletePlan(entry.record.id)
                  else deleteReminder(entry.record.id)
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
              disabled={offline || saving || invalidTime || !title.trim() || !date}
            >
              {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
