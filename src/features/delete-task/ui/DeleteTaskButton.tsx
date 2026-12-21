import { Trash2 } from "lucide-react"
import { useTasks } from "@/entities/task"
import { usePendingCreation } from "@/shared/lib/storage"
import { useLanguage } from "@/shared/lib/i18n"
import { ConfirmAction } from "@/shared/ui/confirm-action"

// Asks first, like every other delete (decision 8 of the 2026-11-09 audit).
export function DeleteTaskButton({
  taskId,
  taskTitle,
  className,
}: {
  taskId: string
  taskTitle: string
  className?: string
}) {
  const { deleteTask } = useTasks()
  const { t } = useLanguage()
  if (usePendingCreation(taskId)) return null

  return (
    <ConfirmAction
      title={t("delete.taskTitle")}
      description={t("delete.taskBody", { title: taskTitle })}
      onConfirm={() => deleteTask(taskId)}
    >
      <button
        type="button"
        className={
          className ??
          "p-1 rounded text-muted-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-destructive transition"
        }
        aria-label={t("tasks.delete")}
      >
        <Trash2 size={13} />
      </button>
    </ConfirmAction>
  )
}
