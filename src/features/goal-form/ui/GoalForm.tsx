import { useCategories } from "@/entities/category"
import { useId, useState } from "react"
import { CalendarDays, Check, X } from "lucide-react"
import { format, parseISO } from "date-fns"
import { toast } from "sonner"
import { useGoals, type Goal } from "@/entities/goal"
import { formatDateKey } from "@/shared/lib/date"
import { useHoldSync } from "@/shared/lib/collectionSync"
import { getDateLocale, useLanguage } from "@/shared/lib/i18n"
import { PALETTE_COLORS } from "@/shared/lib/colors"
import { Button } from "@/shared/ui/button"
import { Calendar } from "@/shared/ui/calendar"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"

// Handles both creating a new goal and editing an existing one — pass
// `goal` to pre-fill the fields and save via update instead of create.
// `defaultTargetDate` is for create mode only (e.g. the day clicked in the
// calendar's day panel) — seeds what the date field WOULD be if the
// toggle is turned on, same as TaskForm's `defaultDueDate`; merely
// suggesting a value shouldn't flip the toggle itself, so a goal added
// from elsewhere still defaults to "no deadline" like it always has.
// Milestones are managed inside widgets/goal-list, not part of this form.
export function GoalForm({
  goal,
  defaultTargetDate,
  onDone,
  mobile = false,
  onSavingChange,
  onCreate,
}: {
  goal?: Goal
  defaultTargetDate?: string
  onDone: () => void
  mobile?: boolean
  onCreate?: (
    draft: Pick<Goal, "title" | "color" | "category" | "targetDate" | "description">,
  ) => Promise<boolean>
  onSavingChange?: (saving: boolean) => void
}) {
  const { addGoal, updateGoal, saveGoal } = useGoals()
  useHoldSync("goal")
  const { t, language } = useLanguage()
  const { categories } = useCategories()
  const [picked, setPicked] = useState(goal?.category)
  const category = picked ?? (goal ? "" : (categories[0]?.name ?? ""))
  const fieldId = useId()
  const [title, setTitle] = useState(goal?.title ?? "")
  const [description, setDescription] = useState(goal?.description ?? "")
  const [hasTargetDate, setHasTargetDate] = useState(!!goal?.targetDate)
  const [targetDate, setTargetDate] = useState(
    goal?.targetDate ?? defaultTargetDate ?? formatDateKey(new Date()),
  )
  const [color, setColor] = useState(goal?.color ?? PALETTE_COLORS[0])
  const [saving, setSaving] = useState(false)
  const [validationError, setValidationError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [pickedDate, setPickedDate] = useState<Date | undefined>()
  const [choosingDate, setChoosingDate] = useState(false)
  const locale = getDateLocale(language)

  async function handleSubmit() {
    if (saving) return
    if (!title.trim()) {
      if (mobile) setValidationError(true)
      return
    }
    const patch = {
      title: title.trim(),
      description: description.trim(),
      targetDate: hasTargetDate ? targetDate : null,
      color,
      category: category || null,
    }
    if (mobile || onCreate) {
      setSaving(true)
      setSaveError(false)
      onSavingChange?.(true)
      const saved = onCreate ? await onCreate(patch) : await saveGoal(patch, goal?.id)
      setSaving(false)
      onSavingChange?.(false)
      if (!saved) {
        setSaveError(true)
        return
      }
      if (!goal) toast.success(t("goals.created"))
    } else if (goal) {
      updateGoal(goal.id, patch)
    } else {
      addGoal(patch)
    }
    onDone()
  }

  if (choosingDate) {
    return (
      <div className="space-y-3" data-goal-date-picker>
        <h3 className="text-sm font-bold">{t("goalForm.deadlineLabel")}</h3>
        <Calendar
          mode="single"
          locale={locale}
          selected={pickedDate}
          defaultMonth={parseISO(targetDate)}
          onSelect={setPickedDate}
          className="mx-auto max-w-full"
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            className="min-h-11"
            variant="outline"
            onClick={() => {
              setHasTargetDate(false)
              setChoosingDate(false)
            }}
          >
            {t("goalForm.noTargetDate")}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={!pickedDate}
            onClick={() => {
              if (!pickedDate) return
              setTargetDate(formatDateKey(pickedDate))
              setHasTargetDate(true)
              setChoosingDate(false)
            }}
          >
            {t("goalForm.applyDate")}
          </Button>
        </div>
        <Button type="button" className="w-full" variant="ghost" onClick={() => setChoosingDate(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    )
  }

  return (
    <div className={mobile ? "space-y-3" : "bg-card border border-primary/25 rounded-2xl p-5 space-y-4"}>
      {mobile && (
        <label htmlFor={fieldId} className="block text-meta text-muted-foreground">
          {t("goalForm.nameLabel")}
        </label>
      )}
      <Input
        id={fieldId}
        autoFocus={!mobile}
        value={title}
        onChange={e => {
          setTitle(e.target.value)
          setValidationError(false)
        }}
        disabled={saving}
        aria-invalid={validationError || undefined}
        aria-describedby={validationError ? fieldId + "-error" : undefined}
        placeholder={t("goalForm.titlePlaceholder")}
        className={
          mobile
            ? "h-11 bg-background"
            : "border-0 border-b border-border rounded-none bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:border-primary"
        }
      />
      {validationError && (
        <p id={fieldId + "-error"} role="alert" className="text-sm text-destructive">
          {t("goalForm.requiredName")}
        </p>
      )}

      {mobile && (
        <label htmlFor={fieldId + "-description"} className="block text-meta text-muted-foreground">
          {t("goalForm.descriptionLabel")}
        </label>
      )}
      <label className="grid gap-1 text-sm">
        {t("tasks.categoryDirectory")}
        <select
          className="rounded-md border bg-background p-2"
          value={category}
          disabled={saving}
          onChange={e => setPicked(e.target.value)}
        >
          {(!categories.length || goal) && <option value="">{t("tasks.noCategory")}</option>}
          {category && !categories.some(c => c.name === category) && <option>{category}</option>}
          {categories.map(c => (
            <option key={c.id}>{c.name}</option>
          ))}
        </select>
      </label>
      <Textarea
        id={fieldId + "-description"}
        value={description}
        disabled={saving}
        onChange={e => setDescription(e.target.value)}
        placeholder={t("goalForm.descriptionPlaceholder")}
        className="text-sm min-h-16 resize-none"
      />

      <fieldset
        disabled={saving}
        className={mobile ? "min-w-0 space-y-3" : "flex gap-4 flex-wrap items-center"}
      >
        {mobile && <p className="text-meta text-muted-foreground">{t("goalForm.deadlineLabel")}</p>}
        {mobile ? (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-0 flex-1 justify-start"
              onClick={() => {
                setPickedDate(hasTargetDate ? parseISO(targetDate) : undefined)
                setChoosingDate(true)
              }}
            >
              <CalendarDays size={16} />
              {hasTargetDate
                ? format(parseISO(targetDate), "d MMM yyyy", { locale })
                : t("goalForm.noTargetDate")}
            </Button>
            {hasTargetDate && (
              <Button
                type="button"
                variant="ghost"
                className="size-11"
                aria-label={t("common.clear")}
                onClick={() => setHasTargetDate(false)}
              >
                <X size={17} />
              </Button>
            )}
          </div>
        ) : (
          <DateTimeField
            date={hasTargetDate ? targetDate : null}
            onDateChange={d => {
              if (d) {
                setHasTargetDate(true)
                setTargetDate(d)
              } else {
                setHasTargetDate(false)
              }
            }}
            placeholder={t("goalForm.noTargetDate")}
          />
        )}

        <div className={mobile ? "space-y-2" : "flex items-center gap-2"}>
          <span className="text-xs text-muted-foreground">{t("common.color")}</span>
          <div className={mobile ? "grid grid-cols-6 gap-1" : "flex gap-1.5 flex-wrap"}>
            {PALETTE_COLORS.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                className={
                  mobile
                    ? "grid size-10 place-items-center rounded-lg"
                    : "w-6 h-6 rounded-full transition-transform"
                }
                style={
                  mobile
                    ? undefined
                    : {
                        backgroundColor: c,
                        outline: color === c ? "2px solid var(--foreground)" : "none",
                        outlineOffset: 2,
                      }
                }
              >
                {mobile && (
                  <span
                    className="grid size-6 place-items-center rounded-full text-slate-950"
                    style={{
                      backgroundColor: c,
                      outline: color === c ? "2px solid var(--foreground)" : "none",
                      outlineOffset: 2,
                    }}
                  >
                    {color === c && <Check size={15} strokeWidth={3} />}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </fieldset>

      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {t("goalForm.saveFailed")}
        </p>
      )}
      <div className={mobile ? "grid grid-cols-2 gap-2 pt-1" : "flex gap-2 justify-end pt-1"}>
        <Button
          variant={mobile ? "outline" : "ghost"}
          size={mobile ? "default" : "sm"}
          disabled={saving}
          onClick={onDone}
          className={mobile ? "min-h-11" : "text-xs"}
        >
          {t("common.cancel")}
        </Button>
        <Button
          size={mobile ? "default" : "sm"}
          disabled={saving}
          onClick={handleSubmit}
          className={mobile ? "min-h-11" : "text-xs"}
        >
          {saving ? t("goalForm.saving") : goal ? t("common.save") : t("goals.addGoal")}
        </Button>
      </div>
    </div>
  )
}
