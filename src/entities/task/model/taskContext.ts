import type {PlannerRequest} from "@/shared/lib/planner"
import { createContext, useContext } from "react"
import type { TaskPage, TaskSummary } from "../api/taskWindow"
import type { Task } from "./task"

export type TaskDraft = Omit<Task, "id" | "updatedAt" | "completedAt" | "createdAt">

export interface TaskContextValue {
  tasks: Task[]
  summary?: TaskSummary | null
  requestPlanner?: (filter:PlannerRequest)=>void
  requestHistory?: (page: TaskPage | null) => void
  omittedCount?: (category?: string | null, day?: string) => number
  isLoaded: boolean
  hasSnapshot: boolean
  loadFailed: boolean
  toggleTask: (id: string) => void
  deleteTask: (id: string) => Promise<void>
  // Returns the new task's id.
  addTask: (task: TaskDraft) => string
  newTaskDrafts: Map<string, Omit<TaskDraft, "completed"> & { id: string }>
  saveTask: (draft: Omit<TaskDraft, "completed">, id?: string, creationId?: string) => Promise<boolean>
  updateTask: (id: string, patch: Partial<Omit<Task, "id" | "updatedAt">>) => void
  reorderTasks: (draggedId: string, targetId: string, category?: string) => void
  refreshTasks: () => Promise<void>
}

export const TaskContext = createContext<TaskContextValue | null>(null)

export function useTasks(): TaskContextValue {
  const ctx = useContext(TaskContext)
  if (!ctx) throw new Error("useTasks must be used within a TaskProvider")
  return ctx
}
