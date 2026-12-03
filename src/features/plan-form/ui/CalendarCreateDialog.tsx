import { useState, type FormEvent } from "react"
import { usePlans } from "@/entities/calendar-plan"
import { useReminders, type ReminderPriority } from "@/entities/reminder"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { minutesFromMidnight } from "@/shared/lib/timeOffset"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"

export function CalendarCreateDialog({
  date: initialDate,
  startTime = null,
  endTime = null,
  initialKind = "plan",
  onClose,
}: {
  date: string
  startTime?: string | null
  endTime?: string | null
  initialKind?: "plan" | "reminder"
  onClose: () => void
}) {
  const { t } = useLanguage()
  const { addPlan } = usePlans()
  const { addReminder } = useReminders()
  const offline = useIsOffline()
  const [kind, setKind] = useState(initialKind)
  const [title, setTitle] = useState("")
  const [date, setDate] = useState(initialDate)
  const [time, setTime] = useState(startTime ?? "")
  const [end, setEnd] = useState(endTime ?? "")
  const [description, setDescription] = useState("")
  const [completed, setCompleted] = useState(false)
  const [priority, setPriority] = useState<ReminderPriority>("normal")
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const plan = kind === "plan"
  const invalidTime = plan && !!end && (!time || end <= time)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (offline || saving || invalidTime || !title.trim() || !date) return
    setSaving(true)
    setSaveFailed(false)
    const shared = { title: title.trim(), date, time: time || null, completed }
    const saved = plan
      ? await addPlan({
          ...shared,
          endTime: end || null,
          description: description.trim() || null,
          durationMinutes: time && end ? minutesFromMidnight(end) - minutesFromMidnight(time) : 60,
          onHold: false,
        })
      : await addReminder({ ...shared, priority })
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
      <DialogContent className="block rounded-[14px] border-border p-0 sm:max-w-[460px]" data-calendar-create>
        <div className="flex min-h-[52px] items-center border-b border-border px-[15px] pr-12">
          <DialogTitle className="text-[17px] font-extrabold">{t("calendar.newEntry")}</DialogTitle>
          <DialogDescription className="sr-only">{t("calendar.entryType")}</DialogDescription>
        </div>
        <form className="space-y-3 p-[15px]" onSubmit={event => void save(event)}>
          <fieldset disabled={saving || offline} className="min-w-0 space-y-3">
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
            <label className="grid gap-1 text-[13px] font-bold">
              {t("goalForm.nameLabel")}
              <Input
                name="title"
                autoFocus
                required
                maxLength={500}
                value={title}
                onChange={event => setTitle(event.target.value)}
              />
            </label>
            <div className="grid grid-cols-[1.15fr_1fr_1fr] gap-2">
              <label className="grid min-w-0 gap-1 text-[13px] font-bold">
                {t("calendar.entryDate")}
                <Input
                  name="date"
                  type="date"
                  required
                  min="0001-01-01"
                  max="9999-12-31"
                  className="h-[39px] px-2"
                  value={date}
                  onChange={event => setDate(event.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-[13px] font-bold">
                {t(plan ? "calendar.entryStart" : "calendar.entryTime")}
                <Input
                  name="time"
                  type="time"
                  className="h-[39px] px-2"
                  value={time}
                  onChange={event => {
                    setTime(event.target.value)
                    if (plan && !event.target.value) setEnd("")
                  }}
                />
              </label>
              {plan ? (
                <label className="grid min-w-0 gap-1 text-[13px] font-bold">
                  {t("taskForm.endTime")}
                  <Input
                    name="end"
                    type="time"
                    className="h-[39px] px-2"
                    aria-invalid={invalidTime}
                    value={end}
                    onChange={event => setEnd(event.target.value)}
                  />
                </label>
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
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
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
