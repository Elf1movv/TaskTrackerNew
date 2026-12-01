import { addDays } from "date-fns"
import type { Task } from "@/entities/task"
import { formatDateKey } from "@/shared/lib/date"

export const deadlineGroups = ["overdue", "today", "upcoming", "later", "undated"] as const
export type DeadlineGroup = (typeof deadlineGroups)[number]

export function groupTaskDeadlines(tasks: Task[], reference: Date): Record<DeadlineGroup, Task[]> {
  const today = formatDateKey(reference)
  const upcomingThrough = formatDateKey(addDays(reference, 7))
  const result: Record<DeadlineGroup, Task[]> = {
    overdue: [],
    today: [],
    upcoming: [],
    later: [],
    undated: [],
  }

  for (const task of tasks) {
    if (task.completed) continue
    const deadline = task.dueDate
    if (!deadline) result.undated.push(task)
    else if (deadline < today) result.overdue.push(task)
    else if (deadline === today) result.today.push(task)
    else if (deadline <= upcomingThrough) result.upcoming.push(task)
    else result.later.push(task)
  }
  return result
}
