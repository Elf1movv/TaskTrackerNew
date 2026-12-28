import { randomUUID } from "node:crypto"
import { Router, type RequestHandler } from "express"
import { requireAuth } from "../middleware/requireAuth.js"

const collections = new Map(Object.entries({
  tasks: "task", goals: "goal", categories: "category", plans: "plan", reminders: "reminder",
  habits: "habit", "habit-groups": "habitGroup", notes: "note",
  sleep: "sleep", mood: "mood", matrix: "matrix", pomodoro: "pomodoro",
}))

// Hints for one API process, never authoritative versions for writes.
// Eviction or restart changes the generation and forces a complete reconciliation.
const revisions = new Map<string, { generation: string; versions: Record<string, number> }>()
const streams = new Map<string, Set<() => void>>()

function snapshot(owner: string) {
  const state = revisions.get(owner) ?? { generation: randomUUID(), versions: {} as Record<string, number> }
  revisions.delete(owner)
  revisions.set(owner, state)
  if (revisions.size > 5000) revisions.delete(revisions.keys().next().value!)
  return state
}

export function taskRevision(owner: string) {
  const { generation, versions } = snapshot(owner)
  return generation + "." + (versions.task ?? 0)
}

export const trackChanges: RequestHandler = (req, res, next) => {
  const path = req.path
  const label = collections.get(path.split("/")[1])
  if (label && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const changed = [label]
    if(label==="goal" && (path==="/goals/link"||path.endsWith("/detach")))changed.push("task","matrix","pomodoro")
    if(label==="goal"&&req.method==="PATCH")changed.push("matrix")
    if (label === "category" || (label === "note" && path.endsWith("/to-task"))) changed.push("task")
    if (label === "habitGroup") changed.push("habit")
    const deletesTask = req.method === "POST" && path === "/tasks/queued/delete"
    if (deletesTask || (req.method === "DELETE" && ["task", "goal", "category"].includes(label))) changed.push("matrix")
    // Routes end the response after committing. "finish" alone misses a client
    // disconnecting between the commit and delivery of the response.
    const end = res.end
    res.end = function (...args: Parameters<typeof end>) {
      res.end = end
      if (req.userId && res.statusCode >= 200 && res.statusCode < 300) {
        const { versions } = snapshot(req.userId)
        for (const key of changed) versions[key] = (versions[key] ?? 0) + 1
        streams.get(req.userId)?.forEach(signal => signal())
      }
      return end.apply(res, args)
    } as typeof end
  }
  next()
}

export const syncRouter = Router()
syncRouter.use(requireAuth)
syncRouter.get("/", (req, res) => {
  res.set("Cache-Control", "private, no-store").json(snapshot(req.userId))
})

syncRouter.get("/events", (req, res) => {
  const owner = req.userId
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no",
  })
  // Only a wake-up signal. The separate snapshot request checks the live session.
  const signal = () => {
    if (!res.writableNeedDrain) res.write("data: 1\n\n")
  }
  const listeners = streams.get(owner) ?? new Set<() => void>()
  streams.set(owner, listeners)
  listeners.add(signal)
  res.write("retry: 5000\n\n")
  const heartbeat = setInterval(() => {
    if (!res.writableNeedDrain) res.write(": keepalive\n\n")
  }, 20000)
  // Bound the lifetime of a subscription if a session is revoked elsewhere.
  const expiry = setTimeout(() => res.end(), 5 * 60000)
  res.once("close", () => {
    clearInterval(heartbeat)
    clearTimeout(expiry)
    listeners.delete(signal)
    if (!listeners.size) streams.delete(owner)
  })
})
