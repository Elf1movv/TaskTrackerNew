import { useMemo, useState, type ReactNode } from "react"
import { useTasks } from "@/entities/task"
import { filterTasks, sortActiveTasks } from "../lib/filterTasks"
import { TasksContext } from "./tasksContext"
const PAGE_SIZE = 10
export function TasksProvider({
  children,
  mobileCategory,
}: {
  children: ReactNode
  mobileCategory?: { name: string | null }
}) {
  const { tasks } = useTasks()
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [page, setPage] = useState(1)
  const mobileName = mobileCategory?.name
  const currentFilter = mobileName === undefined ? categoryFilter : mobileName
  const [previous, setPrevious] = useState(currentFilter)
  if (previous !== currentFilter) {
    setPrevious(currentFilter)
    setPage(1)
  }
  const value = useMemo(() => {
    const filtered =
      mobileName === undefined
        ? filterTasks(tasks, categoryFilter)
        : mobileName === null
          ? tasks
          : tasks.filter(task => task.category === mobileName)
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
      activeTasks: sortActiveTasks(filtered.filter(task => !task.completed)),
      completedPage: completed.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
      completedCount: completed.length,
      categoryFilter,
      setCategoryFilter,
      page: currentPage,
      pageCount,
      setPage,
    }
  }, [tasks, categoryFilter, mobileName, page])
  if (page !== value.page) setPage(value.page)
  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>
}
