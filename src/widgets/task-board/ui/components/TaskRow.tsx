import { FolderInput, Pencil } from "lucide-react"
import { resolveCategoryColor, useCategories } from "@/entities/category"
import { DeleteTaskButton } from "@/features/delete-task"
import { AddToMatrixButton } from "@/entities/matrix"
import { TaskToggleCheckbox } from "@/features/toggle-task"
import { PriorityDot, type Task } from "@/entities/task"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useCompletions } from "@/shared/lib/storage"
import { PointerSortHandle, sortRowClass } from "@/shared/ui/pointer-sort-list"

export function TaskRow({
  task,
  dates = true,
  showCategory,
  sortable = false,
  readOnly,
  onOpen,
  onChangeCategory,
}: {
  dates?: boolean
  task: Task
  showCategory: boolean
  sortable?: boolean
  readOnly: boolean
  onOpen: () => void
  onChangeCategory: () => void
}) {
  const { categories } = useCategories()
  const { t, language } = useLanguage()
  const date = task.completed
    ? t("tasks.doneOn", { date: formatDay(new Date(task.completedAt ?? task.updatedAt), language) })
    : dates && task.dueDate
      ? formatDay(task.dueDate, language)
      : undefined
  const pending = useCompletions()?.rows.some(row => row.kind === "task" && row.id === task.id)
  const draggable = sortable && !pending

  return (
    <div
      data-task-id={task.id}
      data-sort-row={draggable ? task.id : undefined}
      data-sort-title={draggable ? task.title : undefined}
      className={
        sortRowClass +
        " group flex min-h-11 items-center gap-2 border-t border-border px-3 first:border-t-0 hover:bg-sunken"
      }
    >
      <TaskToggleCheckbox taskId={task.id} completed={task.completed} size={19} />
      <div className="min-w-0 flex-1 items-center justify-between gap-x-3 gap-y-0.5 py-2 @min-[32rem]:flex">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onOpen}
            className={`block max-w-full rounded-sm text-left text-sm font-semibold [overflow-wrap:anywhere] hover:underline ${task.completed ? "text-tertiary line-through" : ""}`}
          >
            {task.title}
          </button>
          {task.description && (
            <p className="truncate text-xs text-muted-foreground" title={task.description}>
              {task.description}
            </p>
          )}
        </div>
        {(date || showCategory) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground @min-[32rem]:shrink-0">
            {date && <span className="whitespace-nowrap">{date}</span>}
            {showCategory && (
              <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md bg-fill px-1.5 py-0.5 font-semibold @min-[32rem]:max-w-32">
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ background: resolveCategoryColor(task.category, categories) }}
                  aria-hidden
                />
                <span className="truncate" title={task.category || undefined}>
                  {task.category || t("tasks.noCategory")}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
      <span className="shrink-0" role="img" aria-label={t(`taskForm.${task.priority}`)}>
        <PriorityDot priority={task.priority} size={15} aria-hidden />
      </span>
      <details className="relative shrink-0">
        <summary
          className="list-none cursor-pointer rounded-md p-2 text-muted-foreground hover:bg-fill"
          aria-label={t("tasks.edit") + " · " + task.title}
        >
          •••
        </summary>
        <div className="absolute right-0 z-10 flex items-center gap-1 border rounded-lg bg-card p-1 shadow-raised">
          <button
            type="button"
            onClick={onChangeCategory}
            aria-label={t("tasks.changeCategory") + " · " + task.title}
            title={t("tasks.changeCategory")}
            className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-fill hover:text-foreground"
          >
            <FolderInput size={15} aria-hidden />
          </button>
          {!readOnly && <AddToMatrixButton kind="task" id={task.id} completed={task.completed} />}
          {!readOnly && (
            <button
              type="button"
              onClick={onOpen}
              aria-label={t("tasks.edit")}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-fill hover:text-foreground"
            >
              <Pencil size={14} aria-hidden />
            </button>
          )}
          <DeleteTaskButton task={task} />
        </div>
      </details>
      {sortable && <PointerSortHandle label={t("tasks.move") + " · " + task.title} disabled={!draggable} />}
    </div>
  )
}
