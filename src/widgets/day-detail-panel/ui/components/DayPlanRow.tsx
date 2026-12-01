import { GripVertical } from "lucide-react"
import { EditTaskButton } from "@/features/edit-task"
import { PlanToggleCheckbox } from "@/features/toggle-plan"
import type { CalendarEntry as Task } from "@/entities/calendar-plan"
import { useDragItem } from "@/shared/lib/dnd"
import { useLanguage } from "@/shared/lib/i18n"

export function DayPlanRow({
  task,
  onEdit,
  draggable = true,
  showTime = false,
  showDragHandle = false,
}: {
  task: Task
  onEdit: () => void
  draggable?: boolean
  showTime?: boolean
  showDragHandle?: boolean
}) {
  const { t } = useLanguage()
  const { ref, isDragging } = useDragItem<HTMLElement>({
    type: "calendar-plan-move",
    id: task.id,
    canDrag: draggable,
  })

  return (
    <div
      ref={showDragHandle ? undefined : ref}
      className={`w-full flex items-start gap-2.5 text-left group select-none ${
        draggable && !showDragHandle ? "cursor-grab active:cursor-grabbing" : ""
      }`}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      {draggable && showDragHandle && (
        <button
          ref={ref}
          type="button"
          data-plan-drag-handle={task.id}
          aria-label={t("plans.drag", { title: task.title })}
          className="-ml-1 -my-1.5 flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-tertiary active:cursor-grabbing [-webkit-touch-callout:none]"
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
      )}
      <PlanToggleCheckbox taskId={task.id} completed={task.completed} size={22} />
      <span
        className={`text-sm font-semibold flex-1 text-left leading-snug ${
          task.completed ? "line-through text-tertiary" : ""
        }`}
      >
        {task.title}
        {showTime && (
          <span className="block text-xs tabular-nums text-muted-foreground">
            {task.time ? `${task.time}${task.endTime ? `–${task.endTime}` : ""}` : t("plans.untimed")}
          </span>
        )}
      </span>
      <EditTaskButton onClick={onEdit} />
    </div>
  )
}
