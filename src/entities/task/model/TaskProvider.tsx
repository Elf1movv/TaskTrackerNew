import type {PlannerRequest} from "@/shared/lib/planner"
import { useCallback, useMemo, useState, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { reorderById } from "@/shared/lib/reorder"
import { overlayTasks, useCompletions, usePersistedCollection } from "@/shared/lib/storage"
import { createTaskReader, type TaskPage, type TaskSummary, type TaskView } from "../api/taskWindow"
import { TaskContext, type TaskContextValue, type TaskDraft } from "./taskContext"
import type { Task } from "./task"

export function TaskProvider({ children, view = "current", focus = null }: {
  children: ReactNode
  view?: TaskView
  focus?: string | null
}) {
  const [history, requestHistory] = useState<TaskPage | null>(null)
  const [summary, setSummary] = useState<TaskSummary | null>(null)
  const [planner,requestPlanner]=useState<PlannerRequest>()
  if(view!=="planner"&&planner)requestPlanner(undefined)
  const filter=view==="planner"?planner:undefined
  const request = view === "tasks"||view==="planner" ? history : null
  const [reader] = useState(() => createTaskReader(setSummary))
  const repository = useMemo(() => reader(view, request, focus,filter), [view, request, focus, reader,filter])
  const omittedCount = useCallback((category?: string | null, day?: string) =>
    summary?.omitted.reduce((sum, row) =>
      (category == null || row.category === category) && (!day || day === row.day) ? sum + row.count : sum,
    0) ?? 0, [summary])
  const {
    items: confirmedTasks,
    isLoaded,
    hasSnapshot,
    loadFailed,
    create,
    update,
    remove,
    reorder,
    refresh,
  } = usePersistedCollection<Task>(repository, "task",view!=="planner"||!!filter,view==="planner"?"task-page":"task")

  const queue = useCompletions()
  const pending = queue?.rows
  const createQueued = queue?.createQueued
  const tasks = useMemo(() => {
    if (!pending?.length) return confirmedTasks
    const local: Task[] = []
    for (const { creation, occurredAt } of pending) {
      if (creation && "dueDate" in creation && !confirmedTasks.some(task => task.id === creation.id))
        local.push({ ...creation, createdAt: occurredAt, updatedAt: occurredAt })
    }
    return overlayTasks([...confirmedTasks, ...local], pending)
  }, [confirmedTasks, pending])
  const enqueue = queue?.enqueue
  const toggleTask = useCallback(
    (id: string) => {
      const task = tasks.find(t => t.id === id)
      if (!task) return
      const completed = !task.completed
      if (enqueue) {
        void enqueue({ kind: "task", id, completed, expectedUpdatedAt: task.updatedAt })
        return
      }
      update(id, { completed, completedAt: completed ? new Date().toISOString() : null })
    },
    [tasks, update, enqueue],
  )

  const deleteTask = useCallback((id: string) => remove(id), [remove])

  // RootLayout keys this provider by account. No draft text goes to disk.
  const [newTaskDrafts] = useState<TaskContextValue["newTaskDrafts"]>(() => new Map())

  const createTask = useCallback(
    (task: TaskDraft) => {
      // updatedAt/createdAt are placeholders here — usePersistedCollection.
      // create replaces them with the server's real values once the
      // request resolves.
      const now = new Date().toISOString()
      const id = generateId()
      return { id, saved: create({ ...task, id, updatedAt: now, createdAt: now, completedAt: null }) }
    },
    [create],
  )
  const addTask = useCallback((task: TaskDraft) => createTask(task).id, [createTask])

  const saveTask = useCallback(
    async (draft: Omit<TaskDraft, "completed">, id?: string, creationId?: string) => {
      if (!id) {
        if (createQueued) return createQueued({
          ...draft, id: creationId ?? generateId(), completed: false, completedAt: null,
        })
        const now = new Date().toISOString()
        return create(
          { ...draft, id: creationId ?? generateId(), completed: false, completedAt: null, createdAt: now, updatedAt: now },
          { optimistic: false },
        )
      }
      let saved = false
      await update(id, draft, result => {
        saved = result
      })
      return saved
    },
    [create, update, createQueued],
  )

  const updateTask = useCallback(
    (id: string, patch: Partial<Omit<Task, "id" | "updatedAt">>) => update(id, patch),
    [update],
  )

  const moveQueued = queue?.moveQueued
  const reorderTasks = useCallback(
    (draggedId: string, targetId: string, category?: string) => {
      const visible = tasks.filter(task => !task.completed && !task.dueDate &&
        (category === undefined || task.category === category))
      if (moveQueued) return moveQueued({ kind: "task", category: category ?? null, archived: false,
        from: draggedId, to: targetId, ids: visible.map(task => task.id) })
      return reorder(reorderById(tasks.filter(task => !task.completed), draggedId, targetId))
    },
    [tasks, reorder, moveQueued],
  )

  const value = useMemo(
    () => ({
      tasks,
      isLoaded,
      hasSnapshot,
      loadFailed,
      toggleTask,
      deleteTask,
      addTask,
      saveTask,
      updateTask,
      reorderTasks,
      newTaskDrafts,
      requestPlanner:view==="planner"?requestPlanner:undefined,
      requestHistory,
      summary,
      omittedCount,
      refreshTasks: refresh,
    }),
    [
      tasks,
      isLoaded,
      hasSnapshot,
      loadFailed,
      toggleTask,
      deleteTask,
      addTask,
      saveTask,
      updateTask,
      reorderTasks,
      newTaskDrafts,
      summary,
      view,
      omittedCount,
      refresh,
    ],
  )

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>
}
