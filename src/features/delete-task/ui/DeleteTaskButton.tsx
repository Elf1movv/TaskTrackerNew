import { Trash2 } from "lucide-react"
import { useTasks } from "@/entities/task"
import { useState } from "react"
import { useCompletions, usePendingCreation, type DeleteTarget } from "@/shared/lib/storage"
import { useLanguage } from "@/shared/lib/i18n"
import { ConfirmAction } from "@/shared/ui/confirm-action"

// Asks first, like every other delete (decision 8 of the 2026-11-09 audit).
export function DeleteTaskButton({
  task,
  className,
}: {
  task: DeleteTarget
  className?: string
}) {
  const { deleteTask } = useTasks()
  const { t } = useLanguage()
  const queue = useCompletions()
  const [target, setTarget] = useState<DeleteTarget | null>(null)
  if (usePendingCreation(task.id)) return null

  return (
    <ConfirmAction
      open={!!target}
      onOpenChange={open => setTarget(open ? task : null)}
      title={t("delete.taskTitle")}
      description={t("delete.taskBody", { title: (target ?? task).title })}
      onConfirm={() => target && (queue ? queue.deleteQueued("task", target) : deleteTask(target.id))}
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
