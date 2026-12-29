import type { PlannerRequest, PlannerPage } from "@/shared/lib/planner"
import { collectionOwner, type Repository } from "@/shared/lib/storage"
import type { Task } from "../model/task"
import { taskRepository } from "./taskRepository"

export type TaskView = "current" | "calendar" | "matrix" | "tasks" | "planner"
export type TaskPage = { category: string | null; page: number; linked?: boolean }
export type TaskSummary = {
  planner?: PlannerPage
  filter?: PlannerRequest
  omitted: { category: string; day: string | null; count: number }[]
  pageIds: string[]
  request: TaskPage | null
}

// One revision per account-scoped provider. It advances only with an accepted read.
export function createTaskReader(accept: (summary: TaskSummary | null) => void) {
  let version: string | undefined
  return (view: TaskView, request: TaskPage | null, focus: string | null, filter?: PlannerRequest) =>
    windowRepository(
      view,
      request,
      focus,
      filter,
      () => version,
      (next, summary) => {
        version = next
        accept(summary)
      },
    )
}

function windowRepository(
  view: TaskView,
  request: TaskPage | null,
  focus: string | null,
  filter: PlannerRequest | undefined,
  revision: () => string | undefined,
  accept: (next: string | undefined, summary: TaskSummary | null) => void,
): Repository<Task> {
  const params = new URLSearchParams({
    view: request ? "history" : view === "tasks" ? "current" : view,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  })
  if (view === "planner" && filter) {
    params.set("view", "planner")
    params.set("page", String(filter.page))
    if (filter.category !== null) params.set("category", filter.category)
    if (filter.dates) params.set("dates", "1")
    if (filter.through) params.set("through", filter.through)
    if (filter.search) params.set("search", filter.search)
    if (filter.target) params.set("target", filter.target)
    if (request) params.set("archive", String(request.page))
  } else if (request) {
    if (request.linked) params.set("linked", "1")
    params.set("page", String(request.page))
    if (request.category !== null) params.set("category", request.category)
  }
  // Completed standalone rows are outside the active planner page.
  const focusedId = focus ?? filter?.target
  if (focusedId && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(focusedId))
    params.set("focus", focusedId)
  return {
    ...taskRepository,
    async snapshot(previous) {
      const query = new URLSearchParams(params)
      const known = revision()
      if (request && known && !filter) query.set("activeRevision", known)
      const owner = collectionOwner()
      const response = await fetch(import.meta.env.VITE_API_URL + "/tasks?" + query, {
        headers: owner ? { "X-Collection-Owner": owner } : {},
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new Error("Task list: " + response.status)
      const data = await response.json()
      // During a rolling upgrade the previous server returns the complete array.
      if (Array.isArray(data)) return { items: data, commit: () => accept(undefined, null) }
      const { items, omitted, pageIds, planner } = data
      if (filter && !planner) throw Error("Missing planner window")
      if (![items, omitted, pageIds].every(Array.isArray)) throw new Error("Invalid task window")
      // Only a matching server revision permits reusing the active rows. A
      // process restart, eviction or intervening write returns a full window.
      const received = new Set(items.map((task: Task) => task.id))
      const rows = data.reuseActive
        ? [...previous.filter(task => !task.completed && !received.has(task.id)), ...items]
        : items
      return {
        items: rows,
        commit: () => accept(data.revision, { omitted, pageIds, request, planner, filter }),
      }
    },
  }
}
