import { goalTasks, splitTasks, toggleGoalRow, useGoals } from "@/entities/goal"
import { Checkbox } from "@/shared/ui/checkbox"
import { Flag } from "lucide-react"
import { useNavigate } from "react-router"
import { resolveCategoryColor, useCategories } from "@/entities/category"
import type { Task } from "@/entities/task"
import { TaskToggleCheckbox } from "@/features/toggle-task"
import { useLanguage } from "@/shared/lib/i18n"

// A task's deadline on this day (iteration 3). Deliberately read-only apart
// from the checkbox: a deadline is not a calendar block, so it can't be
// dragged or resized here — the task itself is edited on the Tasks page.
export function DayDeadlineRow({ task }: { task: Task }) {
  const { categories } = useCategories()
  const { t } = useLanguage()
  const navigate = useNavigate()
  return (
    <div data-deadline-row={task.id} className="w-full flex items-center gap-2.5 text-left">
      {task.goalRef ? (
        <LinkedCheck task={task} />
      ) : (
        <TaskToggleCheckbox taskId={task.id} completed={task.completed} size={22} />
      )}
      <Flag
        size={13}
        strokeWidth={2}
        className="shrink-0"
        style={{ color: resolveCategoryColor(task.category, categories) }}
      />
      <button
        type="button"
        onClick={() => navigate(task.goalRef?.href ?? `/tasks?task=${task.id}`)}
        title={t("calendar.openTasks")}
        className={`text-sm font-semibold flex-1 text-left leading-snug hover:underline ${
          task.completed ? "line-through text-tertiary" : ""
        }`}
      >
        {task.title}
      </button>
    </div>
  )
}

function LinkedCheck({ task }: { task: Task }) {
  const { goals, saveTree } = useGoals()
  const { language } = useLanguage()
  const ref = task.goalRef
  const goal = goals.find(g => g.id === ref?.goalId)
  function toggle() {
    if (!goal || !ref || !saveTree) return
    const rows = goalTasks(goal),
      row = rows.find(r => r.id === ref.rowId)
    if (!row) return
    if (
      !ref.childId &&
      row.children.length &&
      !row.completed &&
      !window.confirm(language === "ru" ? "Завершить все подзадачи?" : "Complete all subtasks?")
    )
      return
    const tree = splitTasks(rows.map(r => (r === row ? toggleGoalRow(r, ref.childId) : r)))
    void saveTree(goal, tree.milestones, tree.subgoals)
  }
  return (
    <Checkbox
      aria-label={task.title}
      checked={task.completed}
      disabled={!goal || !saveTree}
      onCheckedChange={toggle}
    />
  )
}
