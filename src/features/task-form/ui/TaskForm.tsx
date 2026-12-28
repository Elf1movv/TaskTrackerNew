import { useCompletions, usePendingCreation } from "@/shared/lib/storage"
import { useEffect, useId, useRef, useState } from "react"
import { generateId } from "@/shared/lib/id"
import { useCategories } from "@/entities/category"
import { PRIORITY_COLORS, useTasks, type Priority, type Task } from "@/entities/task"
import { getTodayKey } from "@/shared/lib/date"
import { useHoldSync } from "@/shared/lib/collectionSync"
import { useLanguage, type TranslationKey } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { Input } from "@/shared/ui/input"
import { Label } from "@/shared/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import { Textarea } from "@/shared/ui/textarea"

const PRIORITIES: Priority[] = ["low", "medium", "high"]
const PRIORITY_LABEL_KEYS: Record<Priority, TranslationKey> = {
  low: "taskForm.low",
  medium: "taskForm.medium",
  high: "taskForm.high",
}

function nextPriority(current: Priority): Priority {
  return PRIORITIES[(PRIORITIES.indexOf(current) + 1) % PRIORITIES.length]
}

// Handles both creating a new task and editing an existing one — pass
// `task` to pre-fill the fields and save via update instead of create.
// `lockedCategory` is for create mode only: when set, the new task is
// silently created in that category and the category picker is hidden —
// used when adding a task from a specific category tab (e.g. Health) so it
// lands back in that same tab. Editing always shows the full picker.
//
// A task date is a deadline; calendar plans are independent records.
//
// `draft` pre-fills a NEW task (e.g. from a note being moved to tasks), and
// `onCreate` replaces the default addTask call for that case — the caller
// saves the task its own way and returns false to keep the form open on
// failure. Editing an existing task ignores both.
export type TaskDraftFields = Omit<Task, "id" | "updatedAt" | "completedAt" | "createdAt">
export function TaskForm({
  task,
  draft,
  lockedCategory,
  categoryOnly = false,
  embedded,
  onCreate,
  confirmedSave,
  readOnly,
  onDone,
}: {
  task?: Task
  draft?: { title: string; description: string | null }
  lockedCategory?: string
  categoryOnly?: boolean
  embedded?: boolean
  onCreate?: (fields: TaskDraftFields) => Promise<boolean>
  confirmedSave?: boolean
  readOnly?: boolean
  onDone: () => void
}) {
  const { addTask, updateTask, saveTask, newTaskDrafts } = useTasks()
  const queue = useCompletions()
  const [base] = useState(() => task && ({
    title: task.title, description: task.description, priority: task.priority, category: task.category, dueDate: task.dueDate,
  }))
  const pending = usePendingCreation(task?.id)
  const drafts = confirmedSave && !task && !onCreate ? newTaskDrafts : undefined
  const draftKey = lockedCategory ?? ""
  const [restored] = useState(() => drafts?.get(draftKey))
  const [creationId] = useState(() => restored?.id ?? generateId())
  const { categories } = useCategories()
  useHoldSync("task")
  const { t } = useLanguage()
  const [title, setTitle] = useState(restored?.title ?? task?.title ?? draft?.title ?? "")
  const [description, setDescription] = useState(restored?.description ?? task?.description ?? draft?.description ?? "")
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const submitting = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const categoryFieldId = useId()
  const [priority, setPriority] = useState<Priority>(restored?.priority ?? task?.priority ?? "medium")
  const [category, setCategory] = useState(restored?.category ?? task?.category ?? lockedCategory ?? categories[0]?.name ?? "")
  const [hasDueDate, setHasDueDate] = useState(!!(restored?.dueDate ?? task?.dueDate))
  const [dueDate, setDueDate] = useState(restored?.dueDate ?? task?.dueDate ?? getTodayKey())
  const showCategoryPicker = !!task || lockedCategory === undefined

  useEffect(() => {
    if (!drafts) return
    if (!title && !description && !drafts.has(draftKey)) return
    drafts.set(draftKey, {
      id: creationId, title, description, priority, category, dueDate: hasDueDate ? dueDate : null,
    })
  }, [drafts, draftKey, creationId, title, description, priority, category, hasDueDate, dueDate])

  function discard() {
    if (drafts?.get(draftKey)?.id === creationId) drafts.delete(draftKey)
    if (mounted.current) onDone()
  }

  async function handleSubmit() {
    if (!title.trim() || saving || submitting.current || pending || readOnly) return
    const patch = categoryOnly && base ? { ...base, category } : {
      title: title.trim(),
      description: description.trim() || null,
      priority,
      category,
      dueDate: hasDueDate ? dueDate : null,
    }
    if (confirmedSave || (task && queue)) {
      submitting.current = true
      setSaving(true)
      setSaveFailed(false)
      // A reopened form may already have a newer draft when this request resolves.
      const submitted = drafts?.get(draftKey)
      try {
        const saved = task && base && queue
          ? await queue.editQueued("task", task.id, base, patch)
          : await saveTask(patch, task?.id, task ? undefined : creationId)
        setSaveFailed(!saved)
        if (!saved || submitted !== drafts?.get(draftKey)) return
      } finally {
        submitting.current = false
        setSaving(false)
      }
    } else if (task) {
      updateTask(task.id, { ...patch, completed: task.completed })
    } else if (onCreate) {
      setSaving(true)
      const saved = await onCreate({ ...patch, completed: false })
      setSaving(false)
      setSaveFailed(!saved)
      if (!saved) return
    } else {
      addTask({ ...patch, completed: false })
    }
    discard()
  }

  const categoryField = showCategoryPicker ? (
    <div className="flex min-w-0 max-w-full items-center gap-2">
      <Label htmlFor={categoryFieldId} className="shrink-0 text-xs text-muted-foreground font-normal">
        {t("taskForm.category")}
      </Label>
      <Select value={category} onValueChange={setCategory}>
        <SelectTrigger id={categoryFieldId} size="sm" className={categoryOnly ? "min-w-0 flex-1 bg-muted data-[size=sm]:h-11" : "text-xs h-8 w-auto min-w-0 bg-muted"}>
          <SelectValue placeholder={t("tasks.noCategory")} className="min-w-0 overflow-hidden" />
        </SelectTrigger>
        <SelectContent className="max-w-[min(26rem,calc(100vw_-_2rem))]">
          {categories.map(c => (
            <SelectItem key={c.id} value={c.name}>
              <span className="whitespace-normal [overflow-wrap:anywhere]">{c.name}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ) : (
    <div className="flex min-w-0 max-w-full items-center gap-2">
      <span className="shrink-0 text-xs text-muted-foreground">{t("taskForm.category")}</span>
      <span className="min-w-0 rounded-lg bg-muted px-2.5 py-1 text-xs [overflow-wrap:anywhere]">
        {lockedCategory ?? category}
      </span>
    </div>
  )

  return (
    <fieldset disabled={saving || pending} className={embedded ? "space-y-4" : "bg-card border border-primary/25 rounded-2xl p-5 space-y-4"}>
      {categoryOnly && task ? (
        <>
          <p className="text-sm font-semibold [overflow-wrap:anywhere]">{task.title}</p>
          {categoryField}
        </>
      ) : (
        <>
          <Input
            autoFocus
            value={title}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => e.key === "Enter" && void handleSubmit()}
            placeholder={t("taskForm.placeholder")}
            className="border-0 border-b border-border rounded-none bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:border-primary"
          />

          <Textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder={t("taskForm.descriptionPlaceholder")}
            className="text-sm min-h-16 resize-none"
          />

          <div className="flex gap-4 flex-wrap items-center">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{t("taskForm.priority")}</span>
              <button
                type="button"
                // Always styled as "active" for its current value — same cycling-button
                // pattern as language-toggle.tsx/theme-toggle.tsx, with a per-priority
                // color (from data, so it stays an inline style)
                style={{
                  borderColor: PRIORITY_COLORS[priority],
                  // A light tint of the same color (owner choice 2026-11-09; the old
                  // `${color}28` never worked because the colors are var(--…)).
                  backgroundColor: `color-mix(in srgb, ${PRIORITY_COLORS[priority]} 16%, transparent)`,
                  color: PRIORITY_COLORS[priority],
                }}
                onClick={() => setPriority(nextPriority(priority))}
                className="px-2.5 py-1 rounded-lg text-xs capitalize transition border"
              >
                {t(PRIORITY_LABEL_KEYS[priority])}
              </button>
            </div>

            {categoryField}

            <DateTimeField
              date={hasDueDate ? dueDate : null}
              onDateChange={d => {
                if (d) {
                  setHasDueDate(true)
                  setDueDate(d)
                } else {
                  setHasDueDate(false)
                }
              }}
              placeholder={t("taskForm.noDueDate")}
            />
          </div>
        </>
      )}

      {pending && <p role="status">{t("offline.wait")}</p>}
      {saveFailed && (
        <p role="alert" className="rounded-md bg-error-bg px-3 py-2 text-sm text-destructive">
          {t("tasks.saveFailed")}
        </p>
      )}
      <div className="flex gap-2 justify-between pt-1">
        <div className="flex gap-2 justify-end ml-auto">
          <Button variant="ghost" size="sm" onClick={discard} className="text-xs">
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            disabled={saving || readOnly || (categoryOnly && category === base?.category)}
            onClick={() => void handleSubmit()}
            className="text-xs"
          >
            {saveFailed ? t("offline.retry") : task ? t("common.save") : t("tasks.addTask")}
          </Button>
        </div>
      </div>
    </fieldset>
  )
}
