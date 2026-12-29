import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { IDBFactory } from "fake-indexeddb"
import { useState } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { TaskProvider, useTasks, type Task } from "@/entities/task"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markStartedOffline, markOnline } from "@/shared/lib/pwa"
import { clearAllCaches, CompletionContext, setCacheUser, useCompletionQueue } from "@/shared/lib/storage"
import { readCache } from "@/shared/lib/storage/collectionCache"
import { queueTransaction } from "@/shared/lib/storage/completionQueue"
import { TaskForm } from "./TaskForm"

vi.mock("@/entities/category", () => ({
  useCategories: () => ({ categories: [{ id: "work", name: "Work", color: "#123456" }] }),
}))

function Editor() {
  const { tasks, isLoaded } = useTasks()
  const [editing, setEditing] = useState(false)
  if (!isLoaded) return null
  const task = tasks[0]
  return (
    <>
      <output data-testid="title">{task?.title}</output>
      {task &&
        (editing ? (
          <TaskForm task={task} onDone={() => setEditing(false)} />
        ) : (
          <button onClick={() => setEditing(true)}>Edit</button>
        ))}
    </>
  )
}

function Session({ owner }: { owner: string }) {
  const queue = useCompletionQueue(owner)
  return (
    <CompletionContext.Provider value={queue}>
      <output data-testid="pending">{queue.rows.length}</output>
      <button onClick={queue.wake}>Sync</button>
      <TaskProvider>
        <Editor />
      </TaskProvider>
    </CompletionContext.Provider>
  )
}

function open(owner: string) {
  setCacheUser(owner)
  return render(<Session owner={owner} />, { wrapper: LanguageProvider })
}

const id = crypto.randomUUID()
const initial: Task = {
  id,
  title: "Original",
  category: "Work",
  priority: "low",
  description: null,
  completed: false,
  completedAt: null,
  dueDate: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
}
const writes = vi.fn()
let online = true
let server: Task
beforeEach(() => {
  localStorage.setItem("mytracker-language", "en")
  vi.stubGlobal("indexedDB", new IDBFactory())
  server = { ...initial }
  online = true
  writes.mockClear()
  const offlineError = new TypeError("Failed to fetch")
  const log = console.error
  vi.spyOn(console, "error").mockImplementation((...args) => {
    if (args[0] !== offlineError) log(...args)
  })
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const owner = new Headers(init.headers).get("X-Collection-Owner")
    if (init.method === "PUT") {
      const payload = JSON.parse(String(init.body))
      writes(url, owner, payload)
      if (!online) throw offlineError
      server = { ...server, ...payload.local, updatedAt: new Date().toISOString() }
      return Response.json({ version: server.updatedAt })
    }
    if (!online) throw offlineError
    return Response.json({
      items: [owner === "a" ? server : { ...initial, title: "Other account" }],
      omitted: [],
      pageIds: [],
    })
  })
})
afterEach(() => {
  cleanup()
  markOnline()
  clearAllCaches()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function saveOffline() {
  const first = open("a")
  await screen.findByText("Original")
  online = false
  act(() => markStartedOffline())
  fireEvent.click(screen.getByText("Edit"))
  fireEvent.change(screen.getByDisplayValue("Original"), { target: { value: "Saved offline" } })
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
  await screen.findByText("Saved offline")
  const rows = await queueTransaction("a")
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    kind: "task",
    id,
    owner: "a",
    edit: { base: { title: "Original" }, local: { title: "Saved offline" } },
  })
  expect(readCache<Task>("task")?.[0].title).toBe("Original")
  expect(writes).not.toHaveBeenCalled()
  first.unmount()
  return rows[0].operationId
}

async function reconnect(operationId: string) {
  online = true
  act(() => markOnline())
  await waitFor(() => expect(screen.getByTestId("pending").textContent).toBe("0"))
  expect(await queueTransaction("a")).toEqual([])
  expect(server.title).toBe("Saved offline")
  expect(readCache<Task>("task")?.[0].title).toBe("Saved offline")
  fireEvent.click(screen.getByText("Sync"))
  await act(async () => {
    await queueTransaction("a")
  })
  expect(writes).toHaveBeenCalledTimes(1)
  expect(writes).toHaveBeenCalledWith(
    expect.stringMatching(/\/tasks\/queued$/),
    "a",
    expect.objectContaining({ id, operationId }),
  )
}

it("restores a saved edit from IndexedDB after an offline remount and drains it once", async () => {
  const operationId = await saveOffline()
  const restored = open("a")
  await screen.findByText("Saved offline")
  expect(screen.getByTestId("pending").textContent).toBe("1")
  expect(writes).not.toHaveBeenCalled()
  await reconnect(operationId)
  restored.unmount()
  online = false
  act(() => markStartedOffline())
  open("a")
  await screen.findByText("Saved offline")
  expect(await queueTransaction("a")).toEqual([])
})

it("isolates a different authenticated session even for the same task id", async () => {
  const operationId = await saveOffline()
  // A different authenticated session, not a forced offline logout.
  online = true
  act(() => markOnline())
  const other = open("b")
  await screen.findByText("Other account")
  expect(await queueTransaction("b")).toEqual([])
  expect(screen.getByTestId("pending").textContent).toBe("0")
  expect(screen.queryByText("Saved offline")).toBeNull()
  expect((await queueTransaction("a")).map(row => row.operationId)).toEqual([operationId])
  expect(writes).not.toHaveBeenCalled()
  other.unmount()
  open("a")
  await screen.findByText("Saved offline")
  await reconnect(operationId)
})
