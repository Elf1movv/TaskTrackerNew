import { PointerSortHandle, PointerSortList } from "@/shared/ui/pointer-sort-list"
import { useState } from "react"
import { Link } from "react-router"
import { Check, ArrowUpRight, Plus, ChevronDown, Trash2 } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { generateId } from "@/shared/lib/id"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { Input } from "@/shared/ui/input"
import { useGoals } from "../model/goalContext"
import type { Goal, Milestone } from "../model/goal"
import { goalTasks, splitTasks, taskKey, type GoalTask } from "../lib/goalTasks"

export function GoalTaskRow({
  goal,
  row,
  list = false,
  dates = true,
  focus = false,
  onDismiss,
  offline = false,
}: {
  goal: Goal
  row: GoalTask
  list?: boolean
  dates?: boolean
  focus?: boolean
  onDismiss?: () => void
  offline?: boolean
}) {
  const { language, t } = useLanguage(),
    ru = language === "ru"
  const { saveTree, reorderMilestones } = useGoals()
  const [expanded, expand] = useState(focus)
  const [editor, edit] = useState<Milestone | null>(focus ? row : null)
  function dismiss() {
    edit(null)
    onDismiss?.()
  }
  const children = row.children
  const key = taskKey(goal, row)
  function write(next: GoalTask | null) {
    const tree = splitTasks(goalTasks(goal).flatMap(r => (r.id !== row.id ? [r] : next ? [next] : [])))
    saveTree?.(goal, tree.milestones, tree.subgoals)
  }
  function replace(item: Milestone | null, id: string) {
    if (id === row.id)
      write(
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
      write({
        ...row,
        children: kids,
        completed: done,
        completedAt: done ? (row.completedAt ?? new Date().toISOString()) : null,
      })
    }
    dismiss()
  }
  function toggle(m: Milestone) {
    const completed = !m.completed,
      completedAt = completed ? new Date().toISOString() : null
    if (m === row && children.length) {
      if (completed && !window.confirm(ru ? "Завершить все подзадачи?" : "Complete all subtasks?")) return
      write({
        ...row,
        completed,
        completedAt,
        children: children.map(c => (c.completed === completed ? c : { ...c, completed, completedAt })),
      })
    } else replace({ ...m, completed, completedAt }, m.id)
  }
  const sub = ru ? "Добавить подзадачу" : "Add subtask"
  function line(m: Milestone) {
    return (
      <div className="flex items-center gap-1 md:gap-2 min-h-12 py-1">
        {!list && !offline && (
          <PointerSortHandle label={t("tasks.move") + " · " + m.title} disabled={false} />
        )}
        <button
          type="button"
          role="checkbox"
          aria-checked={m.completed}
          aria-label={m.title}
          disabled={offline}
          onClick={() => toggle(m)}
          className={
            "size-[19px] shrink-0 rounded-full border-2 grid place-items-center " +
            (m.completed
              ? "bg-primary border-primary text-primary-foreground"
              : "border-border hover:border-primary/40")
          }
        >
          {m.completed && <Check size={10} strokeWidth={3} />}
        </button>
        <button
          className="flex-1 min-w-0 text-left text-sm font-semibold [overflow-wrap:anywhere]"
          onClick={() => edit(m)}
        >
          <span className={m.completed ? "line-through text-muted-foreground" : ""}>{m.title}</span>
          {dates && m.dueDate && <span className="ml-2 text-xs text-muted-foreground">{m.dueDate}</span>}
          {m === row && list && (
            <span className="block truncate text-xs text-muted-foreground md:hidden">
              {goal.category} · {goal.title}
            </span>
          )}
        </button>
        {m === row && list && (
          <>
            <span className="hidden md:block w-28 truncate text-xs">{goal.category}</span>
            <Link
              className="hidden md:block w-32 truncate text-primary text-xs"
              to={"/goals?goal=" + goal.id}
            >
              {goal.title}
            </Link>
          </>
        )}
        {m === row && children.length > 0 && (
          <button
            className="flex items-center text-xs min-h-9"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {children.filter(c => c.completed).length}/{children.length}
            <ChevronDown size={16} />
          </button>
        )}
        {m === row && (
          <button
            className="p-2"
            disabled={offline}
            aria-label={sub}
            title={sub}
            onClick={() => {
              expand(true)
              edit({ id: "", title: "", completed: false })
            }}
          >
            <Plus size={16} />
          </button>
        )}
        {m === row && (
          <Link
            className="p-2 text-primary"
            aria-label={list ? goal.title : t("tasks.title")}
            to={list ? "/goals?goal=" + goal.id : "/tasks?linked=" + encodeURIComponent(key)}
          >
            <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
    )
  }
  return (
    <div
      data-sort-row={list ? undefined : row.id}
      data-sort-title={row.title}
      className="border-t border-border px-3 first:border-t-0"
    >
      {line(row)}
      {expanded && (
        <PointerSortList onMove={(from, to) => reorderMilestones(goal.id, from, to, row.id)}>
          {children.map(c => (
            <div
              key={c.id}
              data-sort-row={c.id}
              data-sort-title={c.title}
              className="ml-5 border-l pl-3 border-border"
            >
              {line(c)}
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
