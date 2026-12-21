import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { startCollectionSync, useHoldSync, useSyncRefresh } from "./collectionSync"

class Stream {
  static latest: Stream
  readyState = 1
  close = vi.fn()
  onmessage?: () => void
  constructor() {
    Stream.latest = this
  }
}

let stop: () => void
let versions: Record<string, number>
let generation: string
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(200) })

beforeEach(() => {
  vi.useFakeTimers()
  versions = {}
  generation = "first"
  vi.stubGlobal("EventSource", Stream)
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ generation, versions })))
})

afterEach(() => {
  stop?.()
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it("batches notifications, reloads only changed collections and disconnects on cleanup", async () => {
  const task = vi.fn(async () => {})
  const note = vi.fn(async () => {})
  renderHook(() => {
    useSyncRefresh("task", task)
    useSyncRefresh("note", note)
  })
  stop = startCollectionSync("alice")
  await tick()
  versions.task = 2
  Stream.latest.onmessage?.()
  Stream.latest.onmessage?.()
  await tick()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    headers: { "X-Collection-Owner": "alice" },
  }))
  expect(task).toHaveBeenCalledOnce()
  expect(note).not.toHaveBeenCalled()
  window.dispatchEvent(new Event("focus"))
  await tick()
  expect(task).toHaveBeenCalledOnce()
  generation = "restart"
  window.dispatchEvent(new Event("focus"))
  await tick()
  expect(task).toHaveBeenCalledTimes(2)
  expect(note).toHaveBeenCalledOnce()
  stop()
  expect(Stream.latest.close).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event("online"))
  await tick()
  expect(fetch).toHaveBeenCalledTimes(4)
})

it("defers changes during editing and retries an unsuccessful refresh on return", async () => {
  const reload = vi.fn().mockRejectedValueOnce(Error("temporary")).mockResolvedValue(true)
  renderHook(() => useSyncRefresh("task", reload))
  const form = renderHook(() => useHoldSync("task"))
  versions.task = 1
  stop = startCollectionSync("alice")
  await tick()
  expect(reload).not.toHaveBeenCalled()
  form.unmount()
  await tick()
  expect(reload).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event("focus"))
  await tick()
  expect(reload).toHaveBeenCalledTimes(2)
  window.dispatchEvent(new Event("connection-restored"))
  await tick()
  expect(reload).toHaveBeenCalledTimes(3)
})

it("reconciles missed changes on visibility and uses polling without EventSource", async () => {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)
  vi.stubGlobal("EventSource", undefined)
  const reload = vi.fn(async () => {})
  renderHook(() => useSyncRefresh("habit", reload))
  stop = startCollectionSync("alice")
  await tick()
  expect(fetch).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  versions.habit = 1
  document.dispatchEvent(new Event("visibilitychange"))
  await tick()
  expect(reload).toHaveBeenCalledOnce()
  versions.habit = 2
  await vi.advanceTimersByTimeAsync(15000)
  expect(reload).toHaveBeenCalledTimes(2)
})

it("stops after account mismatch without refreshing or reopening the stream", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }))
  stop = startCollectionSync("alice")
  await tick()
  expect(Stream.latest.close).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(70000)
  expect(fetch).toHaveBeenCalledOnce()
})
