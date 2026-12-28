import { PlannerRow, RowActions } from "@/shared/ui/planner-row"
import { Checkbox } from "@/shared/ui/checkbox"
import { Button } from "@/shared/ui/button"
import { FolderInput, Pencil } from "lucide-react"
import { resolveCategoryColor, useCategories } from "@/entities/category"
import { DeleteTaskButton } from "@/features/delete-task"
import { AddToMatrixButton } from "@/entities/matrix"

import { useTasks, type Task } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { useCompletions } from "@/shared/lib/storage"
import { PointerSortHandle, sortRowClass } from "@/shared/ui/pointer-sort-list"

export function TaskRow({
  task,
  dates = true,
  sortable = false,
  readOnly,
  onOpen,
  onChangeCategory,
}: {
  dates?: boolean
  task: Task
  sortable?: boolean
  readOnly: boolean
  onOpen: () => void
  onChangeCategory: () => void
}) {
  const { categories } = useCategories()
  const { t } = useLanguage()
  const { toggleTask } = useTasks()
  const pending = useCompletions()?.rows.some(row => row.kind === "task" && row.id === task.id)
  const draggable = sortable && !pending

  return (
    <div
      data-task-id={task.id}
      data-sort-row={draggable ? task.id : undefined}
      data-sort-title={task.title}
      className={sortRowClass + " task28"}
    >
      <PlannerRow
        check={
          <Checkbox
            aria-label={task.title}
            checked={task.completed}
            onCheckedChange={() => toggleTask(task.id)}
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
