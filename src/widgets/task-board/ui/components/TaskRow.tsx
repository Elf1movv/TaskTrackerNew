import { PlannerRow, RowActions } from "@/shared/ui/planner-row"
import { Checkbox } from "@/shared/ui/checkbox"
import { Button } from "@/shared/ui/button"
import { Target, FolderInput, Pencil } from "lucide-react"
import { resolveCategoryColor, useCategories } from "@/entities/category"
import { DeleteTaskButton } from "@/features/delete-task"
import { AddToMatrixButton } from "@/entities/matrix"

import { useTasks, type Task } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { useCompletions } from "@/shared/lib/storage"
import { PointerSortHandle, sortRowClass } from "@/shared/ui/pointer-sort-list"

function focusRow(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true })
  node?.scrollIntoView?.({ block: "center", inline: "nearest" })
}

export function TaskRow({
  focus,
  task,
  dates = true,
  sortable = false,
  readOnly,
  onOpen,
  onChangeCategory,
  onSelect,
  selected,
  selecting,
}: {
  dates?: boolean
  focus?: boolean
  task: Task
  sortable?: boolean
  readOnly: boolean
  onOpen: () => void
  onChangeCategory: () => void
  onSelect?: () => void
  selected?: boolean
  selecting?: boolean
}) {
  const { categories } = useCategories()
  const { t, language } = useLanguage()
  const label = language === "ru" ? "Связать с целью" : "Link to goal"
  const picking = selecting && !task.completed
  const { toggleTask } = useTasks()
  const pending = useCompletions()?.rows.some(row => row.kind === "task" && row.id === task.id)
  const draggable = sortable && !pending

  return (
    <div
      data-task-id={task.id}
      ref={focus ? focusRow : undefined}
      tabIndex={focus ? -1 : undefined}
      data-linked-target={focus || undefined}
      data-sort-row={draggable ? task.id : undefined}
      data-sort-title={task.title}
      className={sortRowClass + " task28"}
    >
      <PlannerRow
        check={
          <Checkbox
            aria-label={picking ? label + " · " + task.title : task.title}
            checked={picking ? selected : task.completed}
            disabled={picking && pending}
            onCheckedChange={() => (picking ? onSelect?.() : toggleTask(task.id))}
          />
        }
        title={task.title}
        done={task.completed}
        open={onOpen}
        category={task.category}
        color={resolveCategoryColor(task.category, categories)}
        changeCategory={onChangeCategory}
        date={dates ? task.dueDate : undefined}
        counter={
          sortable && <PointerSortHandle label={t("tasks.move") + " · " + task.title} disabled={!draggable} />
        }
        actions={
          <RowActions label={t("tasks.edit") + " · " + task.title}>
            {onSelect && !task.completed && !readOnly && !picking && (
              <Button variant="ghost" disabled={pending} onClick={onSelect}>
                <Target />
                {label}
              </Button>
            )}
            <Button variant="ghost" onClick={onOpen}>
              <Pencil />
              {t("tasks.edit")}
            </Button>
            <Button variant="ghost" onClick={onChangeCategory}>
              <FolderInput />
              {t("tasks.changeCategory")}
            </Button>
            {!readOnly && <AddToMatrixButton mobile kind="task" id={task.id} completed={task.completed} />}
            <DeleteTaskButton task={task} />
          </RowActions>
        }
      />
    </div>
  )
}
