import { useMemo, useState, type ReactNode } from "react"
import { useTasks } from "@/entities/task"
import { isDueSoonOrOverdue, useLocalDay } from "@/shared/lib/date"
import { filterTasks, sortActiveTasks } from "../lib/filterTasks"
import { TasksContext } from "./tasksContext"
const PAGE_SIZE = 10
export function TasksProvider({
  children,
  categoryName,
  dueOnly = false,
}: {
  children: ReactNode
  categoryName: string | null
  dueOnly?: boolean
}) {
  const { tasks } = useTasks()
  const day = useLocalDay()
  const [page, setPage] = useState(1)
  const [previous, setPrevious] = useState(categoryName)
  if (previous !== categoryName) {
    setPrevious(categoryName)
    setPage(1)
  }
  const value = useMemo(() => {
    const reference = new Date(day + "T12:00:00")
    const filtered = filterTasks(tasks, categoryName).filter(task =>
      !dueOnly || (!task.completed && isDueSoonOrOverdue(task.dueDate, reference)),
    )
    const completed = filtered
      .filter(task => task.completed)
      .sort(
        (a, b) =>
          (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt) ||
          a.id.localeCompare(b.id),
      )
    const pageCount = Math.max(1, Math.ceil(completed.length / PAGE_SIZE))
    const currentPage = Math.min(page, pageCount)
    return {
      allTasks: tasks,
      selectedTasks: filtered,
      activeTasks: sortActiveTasks(filtered.filter(task => !task.completed)),
      completedPage: completed.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
      completedCount: completed.length,
      page: currentPage,
      pageCount,
      setPage,
    }
  }, [tasks, categoryName, dueOnly, day, page])
  if (page !== value.page) setPage(value.page)
  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>
}
