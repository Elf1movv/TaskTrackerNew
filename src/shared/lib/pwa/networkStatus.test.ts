import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { checkConnection, CHECK_PAUSES_MS, isNetworkError, isOfflineMode, reportNetworkFailure } from "./networkStatus"

let serverUp = false
const fetchMock = vi.fn(async () => {
  if (!serverUp) throw new TypeError("Failed to fetch")
  return new Response('{"ok":true}', { status: 200 })
})

beforeEach(() => {
  vi.useFakeTimers()
  serverUp = false
  fetchMock.mockClear()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(async () => {
  // Leave the module online for the next test.
  serverUp = true
  await vi.advanceTimersByTimeAsync(120_000)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Phones rarely report losing or regaining the network (owner, 2026-11-19).
describe("networkStatus", () => {
  it("keeps the saved view when Wi-Fi reconnects before the server is reachable", async () => {
    reportNetworkFailure()
    window.dispatchEvent(new Event("online"))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(isOfflineMode()).toBe(true)

    serverUp = true
    window.dispatchEvent(new Event("online"))
    await vi.advanceTimersByTimeAsync(0)
    expect(isOfflineMode()).toBe(false)
  })

  it("notices the network is back by asking the server, with growing pauses", async () => {
    reportNetworkFailure() // a data request failed for lack of a network
    expect(isOfflineMode()).toBe(true)

    await vi.advanceTimersByTimeAsync(CHECK_PAUSES_MS[0])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CHECK_PAUSES_MS[1] - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1) // the second pause is longer
    expect(isOfflineMode()).toBe(true)

    serverUp = true // no `online` event comes
    await vi.advanceTimersByTimeAsync(1)
    expect(isOfflineMode()).toBe(false)
  })

  it("asks at most once a minute after the first minute", async () => {
    reportNetworkFailure()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    // 5+10+20+30 s, then every 60 s: 4 + 9 checks in ten minutes.
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(14)
  })

  it("tells a missing network from a server answer", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true)
    expect(isNetworkError(Object.assign(new Error("t"), { name: "TimeoutError" }))).toBe(true)
    expect(isNetworkError(new Error("Failed to update /api/tasks/1: 500"))).toBe(false)
  })
})

it("shares an active connection check with a manual retry", async () => {
  serverUp = true
  const automatic = checkConnection()
  expect(await checkConnection()).toBe(true)
  expect(await automatic).toBe(true)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
