import { Check } from "lucide-react"
import { useTasks } from "@/entities/task"
import { animateTaskMove } from "./animateTaskMove"

export function TaskToggleCheckbox({
  taskId,
  completed,
  size = 20,
  className,
  disabled,
  label,
}: {
  taskId: string
  completed: boolean
  size?: number
  className?: string
  disabled?: boolean
  label?: string
}) {
  const { toggleTask } = useTasks()

  return (
    <button
      onClick={event => {
        animateTaskMove(event.currentTarget, taskId)
        toggleTask(taskId)
      }}
      type="button"
      disabled={disabled}
      className={className ? "shrink-0 " + className : "shrink-0"}
      aria-label={label ?? (completed ? "Mark task as not done" : "Mark task as done")}
      aria-pressed={completed}
    >
      <div
        className={`flex items-center justify-center rounded-full border-2 transition-all duration-150 ease-[ease] ${
          completed
            ? "border-primary bg-primary"
            : "border-border bg-transparent group-hover:border-primary/40"
        }`}
        style={{ width: size, height: size }}
      >
        {completed && (
          <Check size={Math.round(size / 2)} strokeWidth={3} className="text-primary-foreground" />
        )}
      </div>
    </button>
  )
}
