import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { setCacheUser } from "./collectionCache"
import { acknowledge, deliver, nextOperations, overlayHabits, overlayTasks, queueTransaction, type Completion } from "./completionQueue"
import { useCompletionQueue } from "./useCompletionQueue"

vi.mock("./completionQueue", async original => ({
  ...await original<typeof import("./completionQueue")>(),
  queueTransaction: vi.fn(),
}))
const version = "2026-12-01T00:00:00.000Z"
const mark: Completion = {
  kind: "habit", day: "2026-12-01", id: "habit", completed: true, expectedUpdatedAt: version,
  operationId: "one", owner: "a", occurredAt: new Date().toISOString(),
}
const undo = { ...mark, completed: false, operationId: "two" }
let rows: Completion[]
const fetchMock = vi.fn()
const renderQueue = () => renderHook(() => useCompletionQueue("a"), { wrapper: LanguageProvider })

beforeEach(() => {
  rows = []
  setCacheUser("a")
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
  vi.mocked(queueTransaction).mockImplementation(async (owner, change) => {
    expect(owner).toBe("a")
    if (change) rows = change(rows)
    return rows
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("orders changes per day and only advances the first successor on acknowledgment", () => {
  const other = { ...mark, operationId: "other", day: "2026-12-02" }
  const all = [mark, undo, other]
  expect(nextOperations(all)).toEqual([mark, other])
  expect(acknowledge(all, mark, "new")).toEqual([{ ...undo, expectedUpdatedAt: "new" }, other])
  expect(acknowledge([undo], mark, "ignored")).toEqual([undo])
  expect(nextOperations([{ ...mark, issue: "missing" }, undo, other])).toEqual([other])
  expect(overlayHabits([{ id: "habit", completedDates: ["2026-11-30"] }], all)[0].completedDates)
    .toEqual(["2026-11-30", other.day])
  const task = { id: "task", completed: false, completedAt: null }
  expect(overlayTasks([task], [{ ...mark, id: task.id, kind: "task", day: undefined }])[0].completedAt)
    .toBe(mark.occurredAt)
  expect(task.completed).toBe(false)
})

it("does not send expired actions or remove the local copy", async () => {
  rows = [{ ...mark, occurredAt: new Date(Date.now() - 31 * 86400000).toISOString() }]
  renderQueue()
  await waitFor(() => expect(rows[0].issue).toBe("expired"))
  expect(fetchMock).not.toHaveBeenCalled()
})

it("keeps the same ID across a lost response, unmount and resume", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("network"))
  const first = renderQueue()
  await act(() => first.result.current.enqueue(mark))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  const id = rows[0].operationId
  first.unmount()
  fetchMock.mockResolvedValueOnce(Response.json({ version }))
  renderQueue()
  await waitFor(() => expect(rows).toHaveLength(0))
  for (const [, options] of fetchMock.mock.calls) {
    expect(options.headers["X-Collection-Owner"]).toBe("a")
    expect(JSON.parse(options.body)).toMatchObject({ operationId: id, day: mark.day, completed: true })
  }
})

it("uses one operation ID in two queue instances even when the first reply arrives last", async () => {
  rows = [mark]
  let reply!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { reply = resolve }))
    .mockResolvedValueOnce(Response.json({ version, replay: true }))
  const first = renderQueue()
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  renderQueue()
  await waitFor(() => expect(rows).toHaveLength(0))
  await act(async () => reply(Response.json({ version, replay: false })))
  await waitFor(() => expect(first.result.current.rows).toHaveLength(0))
  expect(fetchMock).toHaveBeenCalledTimes(2)
  for (const [, options] of fetchMock.mock.calls) {
    expect(options.headers["X-Collection-Owner"]).toBe(mark.owner)
    expect(JSON.parse(options.body).operationId).toBe(mark.operationId)
  }
})

it("keeps a pending operation isolated until its owner returns", async () => {
  rows = [mark]
  const second = { ...mark, owner: "b", operationId: "second", id: "another" }
  let otherRows = [second]
  vi.mocked(queueTransaction).mockImplementation(async (owner, change) => {
    if (owner === "b") return otherRows = change ? change(otherRows) : otherRows
    return rows = change ? change(rows) : rows
  })
  setCacheUser("b")
  fetchMock.mockImplementation(async () => Response.json({ version }))
  const other = renderHook(() => useCompletionQueue("b"), { wrapper: LanguageProvider })
  await waitFor(() => expect(otherRows).toHaveLength(0))
  expect(rows).toEqual([mark])
  expect(fetchMock).toHaveBeenCalledTimes(1)
  other.unmount()
  setCacheUser("a")
  renderQueue()
  await waitFor(() => expect(rows).toHaveLength(0))
  expect(fetchMock.mock.calls.map(([, options]) =>
    [options.headers["X-Collection-Owner"], JSON.parse(options.body).operationId],
  )).toEqual([["b", second.operationId], ["a", mark.operationId]])
})

it("stops on session loss, retains changes on logout race and only clears reviewed IDs", async () => {
  rows = [mark]
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const { result } = renderQueue()
  await waitFor(() => expect(result.current.sessionLost).toBe(true))
  rows = [mark, undo]
  await act(async () => expect(await result.current.prepareLogout(["one"])).toBe(false))
  expect(rows).toHaveLength(2)
  await act(async () => expect(await result.current.prepareLogout(["one", "two"])).toBe(true))
  expect(rows).toHaveLength(0)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it("never submits when the durable write fails or ownership changes", async () => {
  const { result } = renderQueue()
  vi.mocked(queueTransaction).mockRejectedValueOnce(Error("quota"))
  await act(() => result.current.enqueue(mark))
  expect(result.current.unavailable).toBe(true)
  setCacheUser("b")
  await act(() => result.current.enqueue(mark))
  expect(fetchMock).not.toHaveBeenCalled()
  expect(rows).toEqual([])
})

it("classifies a conflict separately from a transient failure", async () => {
  const { signal } = new AbortController()
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }))
  expect(await deliver(mark, signal)).toBe("conflict")
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }))
  expect(await deliver(mark, signal)).toBe("retry")
})

it.each(["task", "note"])("keeps the original %s text and stable ID while retrying creation", async kind => {
  const draft = { id: crypto.randomUUID(), title: "Trip", description: "Tickets", completed: false }
  const item = kind === "task"
    ? { ...draft, completedAt: null, priority: "medium" as const, category: "Travel", dueDate: null }
    : { ...draft, archivedAt: null }
  fetchMock.mockRejectedValue(new TypeError("network"))
  const first = renderQueue()
  await act(async () => expect(await first.result.current.createQueued(item)).toBe(true))
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  expect(rows).toHaveLength(1)
  first.unmount()
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toContain("/" + kind + "s/queued")
  expect(JSON.parse(options.body)).toMatchObject({ item, operationId: draft.id })
  fetchMock.mockResolvedValueOnce(Response.json({ version }))
  renderQueue()
  await waitFor(() => expect(rows).toHaveLength(0))
  expect(fetchMock.mock.calls[1][1].body).toBe(options.body)
})

it("retains creation if reloading the server list fails after acknowledgment", async () => {
  const listener = (event: Event) => (event as CustomEvent).detail.reads.push(Promise.resolve(false))
  window.addEventListener("completion-saved", listener)
  try {
    fetchMock.mockResolvedValueOnce(Response.json({ version }))
    const { result } = renderQueue()
    await act(async () => {
      await result.current.createQueued({ id: crypto.randomUUID(), title: "Keep me", description: null, completed: false, archivedAt: null })
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(rows[0].creation?.title).toBe("Keep me")
  } finally {
    window.removeEventListener("completion-saved", listener)
  }
})
