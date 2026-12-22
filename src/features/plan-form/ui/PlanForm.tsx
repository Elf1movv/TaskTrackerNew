import { useState } from "react"
import { usePlans, type CalendarPlan } from "@/entities/calendar-plan"
import { formatDateKey } from "@/shared/lib/date"
import { useHoldSync } from "@/shared/lib/collectionSync"
import { useLanguage } from "@/shared/lib/i18n"
import { useCompletions } from "@/shared/lib/storage"
import { minutesFromMidnight } from "@/shared/lib/timeOffset"
import { Button } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { ConfirmAction } from "@/shared/ui/confirm-action"
export function PlanForm({
  plan,
  defaultDate,
  defaultTime = null,
  defaultEndTime = null,
  embedded,
  confirmedSave = false,
  onDone,
}: {
  plan?: CalendarPlan
  defaultDate?: string
  defaultTime?: string | null
  defaultEndTime?: string | null
  embedded?: boolean
  confirmedSave?: boolean
  onDone: () => void
}) {
  useHoldSync("plan")
  const { t } = useLanguage()
  const [original] = useState(plan)
  const readOnly = !!useCompletions()?.rows.some(row =>
    row.kind === "plan" && row.id === plan?.id && (!row.draft || row.issue))
  const { addPlan, updatePlan, deletePlan } = usePlans()
  const [title, setTitle] = useState(plan?.title ?? "")
  const [description, setDescription] = useState(plan?.description ?? "")
  const [date, setDate] = useState(plan ? plan.date : (defaultDate ?? formatDateKey(new Date())))
  const [time, setTime] = useState(plan ? plan.time : defaultTime)
  const [endTime, setEndTime] = useState(plan ? plan.endTime : defaultEndTime)
  const [onHold, setOnHold] = useState(plan?.onHold ?? false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [previousDefault, setPreviousDefault] = useState(defaultDate)
  if (previousDefault !== defaultDate) {
    setPreviousDefault(defaultDate)
    if (!plan && defaultDate) {
      setDate(defaultDate)
      setOnHold(false)
    }
  }
  const invalidTime = !onHold && !!time && !!endTime && endTime <= time
  async function save() {
    if (readOnly || saving || invalidTime || !title.trim() || (!onHold && !date)) return
    setSaving(true)
    setSaveFailed(false)
    const fields = {
      title: title.trim(),
      description: description.trim() || null,
      date: onHold ? null : date,
      time: onHold ? null : time,
      endTime: onHold || !time ? null : endTime,
      durationMinutes:
        time && endTime && endTime > time
          ? minutesFromMidnight(endTime) - minutesFromMidnight(time)
          : (plan?.durationMinutes ?? 60),
      onHold,
      completed: plan?.completed ?? false,
    }
    const saved = plan
      ? await new Promise<boolean>(resolve => updatePlan(plan.id, fields, resolve, original))
      : await addPlan(fields)
    if (!saved) {
      setSaving(false)
      setSaveFailed(confirmedSave)
      return
    }
    onDone()
  }
  return (
    <div className={embedded ? "space-y-4" : "bg-card border border-primary/25 rounded-xl p-5 space-y-4"}>
      <Input
        autoFocus
        placeholder={t("plans.placeholder")}
        aria-label={t("plans.placeholder")}
        maxLength={500}
        readOnly={readOnly}
        value={title}
        onChange={e => setTitle(e.target.value)}
      />
      <Textarea maxLength={50000}
        placeholder={t("notes.description")}
        readOnly={readOnly}
        value={description}
        onChange={e => setDescription(e.target.value)}
      />
      {readOnly && date && (
        <p className="text-sm text-muted-foreground">
          {[date, [time, endTime].filter(Boolean).join("–")].filter(Boolean).join(" · ")}
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant={onHold ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setOnHold(v => !v)
              if (!date) setDate(defaultDate ?? formatDateKey(new Date()))
            }}
          >
            {t("plans.hold")}
          </Button>
          {!onHold && (
            <DateTimeField
              date={date}
              onDateChange={setDate}
              clearable={false}
              time={time}
              onTimeChange={value => {
                setTime(value)
                if (!value) setEndTime(null)
              }}
              endTime={endTime}
              onEndTimeChange={setEndTime}
            />
          )}
        </div>
      )}
      {invalidTime && <p className="text-xs text-destructive">{t("plans.invalidTime")}</p>}
      {saveFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t("calendar.saveFailed")}
        </p>
      )}
      <div className="flex flex-wrap gap-2 justify-end">
        {plan && !readOnly && (
          <ConfirmAction
            title={t("delete.planTitle")}
            description={t("plans.deleteBody")}
            contentClassName="max-md:duration-150 max-md:data-[state=open]:zoom-in-100 max-md:data-[state=closed]:zoom-out-100 motion-reduce:animate-none"
            onConfirm={async () => {
              if (await deletePlan(plan.id, original)) onDone()
            }}
          >
            <Button variant="ghost" size="sm" className="mr-auto text-destructive">
              {t("common.delete")}
            </Button>
          </ConfirmAction>
        )}
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        {!readOnly && (
          <Button size="sm" disabled={saving || invalidTime || !title.trim()} onClick={() => void save()}>
            {t("common.save")}
          </Button>
        )}
      </div>
    </div>
  )
}
