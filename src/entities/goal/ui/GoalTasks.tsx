import { reorderById } from "@/shared/lib/reorder"
import type { saveGoalItem } from "../api/saveGoalItem"
import { PlannerRow, RowActions } from "@/shared/ui/planner-row"
import { Checkbox } from "@/shared/ui/checkbox"
import { PointerSortHandle, PointerSortList } from "@/shared/ui/pointer-sort-list"
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { Target, ArrowUpRight, Plus, ChevronDown, Trash2 } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { generateId } from "@/shared/lib/id"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { useGoals } from "../model/goalContext"
import type { Goal, Milestone } from "../model/goal"
import { toggleGoalRow, goalTasks, splitTasks, taskKey, type GoalTask } from "../lib/goalTasks"

export function GoalTaskRow({
  goal,
  row,
  list = false,
  color,
  compact,
  dates = true,
  focus = false,
  focusChild,
  onDismiss,
  persist,
  offline: readOnly = false,
}: {
  goal: Goal
  row: GoalTask
  color?: string
  compact?: boolean
  list?: boolean
  dates?: boolean
  focus?: boolean
  focusChild?: string
  onDismiss?: () => void
  persist?: typeof saveGoalItem
  offline?: boolean
}) {
  const { language, t } = useLanguage(),
    ru = language === "ru"
  const { saveTree, reorderMilestones } = useGoals()
  const [saving, setSaving] = useState(false)
  const offline = readOnly || saving
  const [expanded, expand] = useState(Boolean(focusChild))
  const [editor, edit] = useState<Milestone | null>(null)

  const focusNode = useCallback((node: HTMLDivElement | null) => {
    node?.focus({ preventScroll: true })
    node?.scrollIntoView?.({ block: "center" })
  }, [])
  const hasChildTarget = Boolean(focusChild && row.children.some(c => c.id === focusChild))
  const target = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focus) return
    if (hasChildTarget) return
    const node = target.current
    node?.focus({ preventScroll: true })
    node?.scrollIntoView?.({ block: "center", inline: "nearest" })
  }, [focus, hasChildTarget])
  function dismiss() {
    edit(null)
    onDismiss?.()
  }
  const children = row.children
  const key = taskKey(goal, row)
  async function write(next: GoalTask | null) {
    if (persist) {
      const tree = splitTasks(next ? [next] : [])
      setSaving(true)
      try {
        return await persist(goal, row.id, tree.milestones[0] ?? tree.subgoals[0] ?? null)
      } finally {
        setSaving(false)
      }
    }
    const tree = splitTasks(goalTasks(goal).flatMap(r => (r.id !== row.id ? [r] : next ? [next] : [])))
    void saveTree?.(goal, tree.milestones, tree.subgoals)
    return true
  }
  async function replace(item: Milestone | null, id: string) {
    let saved: boolean
    if (id === row.id)
      saved = await write(
        item
          ? {
              ...row,
              title: item.title,
              description: item.description,
              priority: item.priority,
              dueDate: item.dueDate,
              completed: item.completed,
              completedAt: item.completedAt,
            }
          : null,
      )
    else {
      const kids = id
        ? children.flatMap(c => (c.id !== id ? [c] : item ? [item] : []))
        : item
          ? [...children, { ...item, id: generateId() }]
          : children
      const done = kids.length > 0 && kids.every(c => c.completed)
      saved = await write({
        ...row,
        children: kids,
        completed: done,
        completedAt: done ? (row.completedAt ?? new Date().toISOString()) : null,
      })
    }
    if (saved) dismiss()
  }
  function toggle(m: Milestone) {
    if (
      m === row &&
      children.length &&
      !m.completed &&
      !window.confirm(ru ? "Завершить все подзадачи?" : "Complete all subtasks?")
    )
      return
    void write(toggleGoalRow(row, m === row ? undefined : m.id))
  }
  const sub = ru ? "Добавить подзадачу" : "Add subtask"

  const check = (m: Milestone) => (
    <Checkbox
      aria-label={m.title}
      checked={m.completed}
      disabled={offline}
      onCheckedChange={() => toggle(m)}
    />
  )
  const counter = children.length > 0 && (
    <button className="counter28" aria-expanded={expanded} onClick={() => expand(!expanded)}>
      {children.filter(c => c.completed).length}/{children.length}
      <ChevronDown />
    </button>
  )
  function addChild() {
    expand(true)
    edit({ id: "", title: "", completed: false })
  }
  const openTask = ru ? "Открыть в задачах" : "Open in tasks"
  return (
    <div
      ref={target}
      tabIndex={focus ? -1 : undefined}
      data-linked-target={focus || undefined}
      className={list ? "task28" : "branch28"}
      data-sort-row={list ? undefined : row.id}
      data-sort-title={row.title}
    >
      {list ? (
        <PlannerRow
          check={check(row)}
          title={row.title}
          done={row.completed}
          open={() => edit(row)}
          counter={counter}
          category={goal.category ?? ""}
          color={color}
          date={dates ? (row.dueDate ?? null) : undefined}
          goal={
            <Link className="goal28" to={"/goals?goal=" + goal.id}>
              <Target />
              <span>{goal.title}</span>
            </Link>
          }
          actions={
            <RowActions label={t("tasks.edit") + " · " + row.title}>
              <Button variant="ghost" onClick={() => edit(row)}>
                {t("tasks.edit")}
              </Button>
              <Button disabled={offline} variant="ghost" onClick={addChild}>
                <Plus />
                {sub}
              </Button>
            </RowActions>
          }
        />
      ) : (
        <div className="node28">
          {!compact && !offline && (
            <PointerSortHandle label={t("tasks.move") + " · " + row.title} disabled={false} />
          )}
          {check(row)}
          <button className={"name28 " + (row.completed ? "strike28" : "")} onClick={() => edit(row)}>
            {row.title}
          </button>
          {compact && (
            <small className="cardMeta30">
              {row.completed
                ? ru
                  ? "Выполнено"
                  : "Done"
                : (row.dueDate ?? (ru ? "Без срока" : "No deadline"))}
            </small>
          )}
          {counter}
          <Button asChild variant="ghost" size="icon" className="openTask">
            <Link
              title={openTask}
              aria-label={openTask + " · " + row.title}
              to={"/tasks?linked=" + encodeURIComponent(key)}
            >
              <ArrowUpRight />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="addChild"
            disabled={offline}
            title={sub}
            aria-label={sub + " · " + row.title}
            onClick={addChild}
          >
            <Plus />
          </Button>
        </div>
      )}
      {expanded && children.length > 0 && (
        <PointerSortList
          className="kids28"
          onMove={(from, to) => {
            if (persist) void write({ ...row, children: reorderById(children, from, to) })
            else reorderMilestones(goal.id, from, to, row.id)
          }}
        >
          {children.map(c => (
            <div
              key={c.id}
              ref={c.id === focusChild ? focusNode : undefined}
              tabIndex={c.id === focusChild ? -1 : undefined}
              data-sort-row={c.id}
              data-sort-title={c.title}
            >
              {!offline && <PointerSortHandle label={t("tasks.move") + " · " + c.title} disabled={false} />}
              {check(c)}
              <button className={c.completed ? "strike28" : ""} onClick={() => edit(c)}>
                {c.title}
              </button>
              {dates && c.dueDate && <small>{c.dueDate}</small>}
            </div>
          ))}
        </PointerSortList>
      )}
      {editor && (
        <Dialog open onOpenChange={v => !v && dismiss()}>
          <DialogContent aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editor.id ? t("tasks.editTitle") : sub}</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {goal.category} · {goal.title}
            </p>
            <form
              className="grid gap-3"
              onSubmit={e => {
                e.preventDefault()
                if (!offline && editor.title.trim())
                  replace({ ...editor, title: editor.title.trim() }, editor.id)
              }}
            >
              <Input
                required
                aria-label={t("tasks.title")}
                value={editor.title}
                onChange={e => edit({ ...editor, title: e.target.value })}
              />
              <Input
                placeholder={t("goalForm.descriptionPlaceholder")}
                value={editor.description ?? ""}
                onChange={e => edit({ ...editor, description: e.target.value })}
              />
              <Input
                type="date"
                aria-label={ru ? "Дата" : "Date"}
                value={editor.dueDate ?? ""}
                onChange={e => edit({ ...editor, dueDate: e.target.value || null })}
              />
              <select
                aria-label={ru ? "Приоритет" : "Priority"}
                className="bg-background p-2 border rounded-md"
                value={editor.priority ?? "medium"}
                onChange={e => edit({ ...editor, priority: e.target.value as Milestone["priority"] })}
              >
                {(["low", "medium", "high"] as const).map(p => (
                  <option key={p} value={p}>
                    {t(`taskForm.${p}`)}
                  </option>
                ))}
              </select>
              <Button disabled={offline || !editor.title.trim()}>{ru ? "Сохранить" : "Save"}</Button>
              {editor.id && (
                <Button
                  disabled={offline}
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (
                      window.confirm(
                        ru ? "Удалить вместе с вложенными подзадачами?" : "Delete including subtasks?",
                      )
                    )
                      replace(null, editor.id)
                  }}
                >
                  <Trash2 size={16} />
                  {ru ? "Удалить" : "Delete"}
                </Button>
              )}
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
