import { useState } from "react"
import {
  REMINDER_PRIORITY_COLORS,
  useReminders,
  type Reminder,
  type ReminderPriority,
} from "@/entities/reminder"
import { getTodayKey } from "@/shared/lib/date"
import { useHoldSync } from "@/shared/lib/collectionSync"
import { useLanguage, type TranslationKey } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { Input } from "@/shared/ui/input"
import { TimePicker } from "@/shared/ui/time-picker"

const PRIORITIES: ReminderPriority[] = ["normal", "critical"]
const PRIORITY_LABEL_KEYS: Record<ReminderPriority, TranslationKey> = {
  normal: "reminderForm.priorityNormal",
  critical: "reminderForm.priorityCritical",
}

function nextPriority(current: ReminderPriority): ReminderPriority {
  return PRIORITIES[(PRIORITIES.indexOf(current) + 1) % PRIORITIES.length]
}

// Same cycling-toggle pattern as TaskForm's priority button, just over the
// two-value ReminderPriority instead of Task's three.
// Handles both creating a new reminder and editing an existing one — pass
// `reminder` to pre-fill and save via update instead of create.
// `lockedDate` is for create mode only: when set (e.g. adding from a
// specific day's panel on the calendar), the date picker is hidden and the
// reminder is created on that exact day — mirrors TaskForm's
// `lockedCategory`, just for date instead of category.
export function ReminderForm({
  reminder,
  lockedDate,
  defaultTime,
  embedded,
  confirmedSave = false,
  onDelete,
  onDone,
}: {
  reminder?: Reminder
  lockedDate?: string
  defaultTime?: string | null
  embedded?: boolean
  confirmedSave?: boolean
  onDelete?: () => void
  onDone: () => void
}) {
  const { addReminder, updateReminder } = useReminders()
  useHoldSync("reminder")
  const { t } = useLanguage()
  const offline = useIsOffline()
  const readOnly = !!reminder && offline
  const [title, setTitle] = useState(reminder?.title ?? "")
  const [date, setDate] = useState(reminder?.date ?? lockedDate ?? getTodayKey())
  const [time, setTime] = useState<string | null>(reminder?.time ?? defaultTime ?? null)
  const [priority, setPriority] = useState<ReminderPriority>(reminder?.priority ?? "normal")
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // `lockedDate` only streamlines quick-add from a specific day's panel —
  // it shouldn't also make an existing reminder's date permanently
  // unchangeable. Editing (`reminder` set) always shows the picker, so a
  // reminder created from one day's panel can still be moved to another.
  const showDatePicker = !lockedDate || !!reminder

  async function handleSubmit() {
    if (!title.trim() || saving || readOnly) return
    const patch = { title: title.trim(), date, time, priority }
    if (reminder && !confirmedSave) {
      updateReminder(reminder.id, { ...patch, completed: reminder.completed })
      onDone()
      return
    }
    setSaving(true)
    setSaveFailed(false)
    const saved = reminder
      ? await new Promise<boolean>(resolve => updateReminder(reminder.id, patch, resolve))
      : await addReminder({ ...patch, completed: false })
    if (!saved) {
      setSaving(false)
      setSaveFailed(true)
      return
    }
    onDone()
  }

  return (
    <div className={embedded ? "space-y-4" : "bg-card border border-primary/25 rounded-2xl p-5 space-y-4"}>
      <Input
        autoFocus
        value={title}
        readOnly={readOnly}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter") void handleSubmit()
        }}
        placeholder={t("reminderForm.placeholder")}
        className="border-0 border-b border-border rounded-none bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:border-primary"
      />

      {offline && !reminder && <p className="text-sm text-muted-foreground">{t("offline.reminder")}</p>}
      {readOnly && (
        <p className="text-sm text-muted-foreground">
          {[date, time, t(PRIORITY_LABEL_KEYS[priority])].filter(Boolean).join(" · ")}
        </p>
      )}
      {!readOnly && (
        <div className="flex gap-4 flex-wrap items-center">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{t("reminderForm.priority")}</span>
            <button
              type="button"
              // color comes from the priority, so it stays an inline style
              style={{
                borderColor: REMINDER_PRIORITY_COLORS[priority],
                backgroundColor: `color-mix(in srgb, ${REMINDER_PRIORITY_COLORS[priority]} 16%, transparent)`,
                color: REMINDER_PRIORITY_COLORS[priority],
              }}
              onClick={() => setPriority(nextPriority(priority))}
              className="px-2.5 py-1 rounded-lg text-xs transition border"
            >
              {t(PRIORITY_LABEL_KEYS[priority])}
            </button>
          </div>

          {showDatePicker ? (
            <DateTimeField
              date={date}
              onDateChange={d => d && setDate(d)}
              clearable={false}
              time={time}
              onTimeChange={setTime}
            />
          ) : (
            <TimePicker value={time} onChange={setTime} />
          )}
        </div>
      )}
      {saveFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t("calendar.saveFailed")}
        </p>
      )}

      <div className="flex gap-2 justify-between pt-1">
        {onDelete && !readOnly && (
          <Button variant="ghost" size="sm" onClick={onDelete} className="text-xs text-destructive">
            {t("common.delete")}
          </Button>
        )}
        <div className="flex gap-2 justify-end ml-auto">
          <Button variant="ghost" size="sm" onClick={onDone} className="text-xs">
            {t("common.cancel")}
          </Button>
          {!readOnly && (
            <Button size="sm" disabled={saving} onClick={() => void handleSubmit()} className="text-xs">
              {reminder ? t("common.save") : t("reminders.addReminder")}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
