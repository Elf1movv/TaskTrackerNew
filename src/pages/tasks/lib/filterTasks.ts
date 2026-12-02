import { type Task } from "@/entities/task"

export function filterTasks(tasks: Task[], categoryName: string | null): Task[] {
  return categoryName === null ? tasks : tasks.filter(task => task.category === categoryName)
}

// Active tasks: dated ones first by deadline (manual order breaks ties),
// then undated ones in manual order. `tasks` arrives in manual order (the
// server's `order`), and Array.prototype.sort is stable, so equal keys keep
// that order.
export function sortActiveTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    if (a.dueDate) return -1
    if (b.dueDate) return 1
    return 0
  })
}
