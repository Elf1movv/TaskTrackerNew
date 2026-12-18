import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { Pomodoro } from "./Pomodoro"
import { advance, left, readTimer, start } from "./timer"

vi.mock("@/entities/note", () => ({ useNotes: () => ({ notes: [{ id: "n", title: "Write" }] }) }))
vi.mock("@/entities/task", () => ({ useTasks: () => ({ tasks: [{ id: "t", title: "Read" }] }) }))
vi.mock("@/entities/goal", () => ({ useGoals: () => ({ goals: [{ id: "g", title: "Learn" }] }) }))
vi.mock("@/entities/habit", () => ({ useHabits: () => ({ habits: [{ id: "h", title: "Walk" }] }) }))

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem("mytracker-language", "en")
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
})
const view = (path: string, user = "one") => (
  <LanguageProvider>
    <Pomodoro key={user} userId={user} path={path} />
  </LanguageProvider>
)

it.each([
  ["/today", "Write"],
  ["/tasks", "Read"],
  ["/goals", "Learn"],
  ["/habits", "Walk"],
])("offers a contextual link on %s", (path, title) => {
  render(view(path))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  expect(screen.getByRole("option", { name: title })).toBeTruthy()
  expect(screen.getByRole("option", { name: "No link" })).toBeTruthy()
})

it("keeps the active link across navigation, reload and calendar, and scopes it by user", () => {
  vi.useFakeTimers()
  const app = render(view("/tasks"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "t" } })
  fireEvent.click(screen.getByRole("button", { name: "Start focus" }))
  expect(localStorage.getItem("mytracker:pomodoro:one")).not.toContain("Read")
  app.rerender(view("/calendar"))
  expect(screen.queryByRole("button")).toBeNull()
  act(() => vi.advanceTimersByTime(60000))
  app.rerender(view("/today", "two"))
  expect(screen.getByRole("button", { name: "Pomodoro" })).toBeTruthy()
  app.rerender(view("/goals"))
  fireEvent.click(screen.getByRole("button", { name: /24:00/ }))
  expect(screen.getByText("Read")).toBeTruthy()
  fireEvent.click(screen.getByText("Pause"))
  act(() => vi.advanceTimersByTime(10000))
  expect(screen.getByText("Paused")).toBeTruthy()
  fireEvent.click(screen.getByText("Resume"))
  fireEvent.click(screen.getByText("Stop"))
  expect(readTimer("mytracker:pomodoro:one")).toBeNull()
})

it("reflects another tab and waits at zero until the next interval is started", () => {
  vi.useFakeTimers()
  render(view("/today"))
  const key = "mytracker:pomodoro:one"
  localStorage.setItem(key, JSON.stringify(start("today", "", false, Date.now() - 1499000)))
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key }))
  })
  act(() => vi.advanceTimersByTime(6000))
  fireEvent.click(screen.getByRole("button", { name: /00:00/ }))
  fireEvent.click(screen.getByRole("button", { name: "Break · 5 min" }))
  expect(screen.getByRole("button", { name: /05:00/ })).toBeTruthy()
  localStorage.removeItem(key)
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key }))
  })
  expect(screen.getByRole("button", { name: "Pomodoro" })).toBeTruthy()
})

it("preserves sub-second precision on pause and handles malformed storage", () => {
  const paused = advance(start("tasks", "", false, 0), 1234)
  expect(left(advance(paused, 5000), 6000)).toBe(1500000 - 2234)
  localStorage.setItem("bad", "{")
  expect(readTimer("bad")).toBeNull()
})

const toneStart = vi.fn()
class TestAudio {
  state = "running"
  currentTime = 0
  close = async () => {}
  createOscillator() {
    return { frequency: { value: 0 }, start: toneStart, stop: vi.fn(), connect: vi.fn() }
  }
  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }
  }
}

it("plays two start tones and one finish chord even when the timer is hidden in Calendar", () => {
  vi.useFakeTimers()
  vi.stubGlobal("AudioContext", TestAudio)
  toneStart.mockClear()
  const app = render(view("/today"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.click(screen.getByText("Start focus"))
  expect(toneStart).toHaveBeenCalledTimes(2)
  app.rerender(view("/calendar"))
  act(() => vi.advanceTimersByTime(1501000))
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  expect(toneStart).toHaveBeenCalledTimes(5)
})

it("remembers a muted timer and never sounds in a second tab", () => {
  vi.useFakeTimers()
  vi.stubGlobal("AudioContext", TestAudio)
  toneStart.mockClear()
  const app = render(view("/today"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.click(screen.getByRole("button", { name: "Timer sound" }))
  fireEvent.click(screen.getByText("Start focus"))
  app.unmount()
  render(view("/today"))
  act(() => vi.advanceTimersByTime(1501000))
  fireEvent.click(screen.getByRole("button", { name: /00:00/ }))
  expect(screen.getByRole("button", { name: "Timer sound" }).getAttribute("aria-pressed")).toBe("false")
  expect(toneStart).not.toHaveBeenCalled()
})

it("updates open statistics at zero, skips breaks and retains only one completion", () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 18, 10))
  const app = render(view("/tasks"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "t" } })
  fireEvent.click(screen.getByText("Start focus"))
  fireEvent.click(screen.getByRole("button", { name: /25:00/ }))
  fireEvent.click(screen.getByText("Statistics"))
  expect(screen.getByText(/No completed/)).toBeTruthy()
  act(() => vi.advanceTimersByTime(1501000))
  expect(screen.getByText("Read")).toBeTruthy()
  expect(screen.getByText("100%")).toBeTruthy()
  fireEvent.click(screen.getByText("Week"))
  fireEvent.click(screen.getByText("Month"))
  fireEvent.click(screen.getByText("Timer"))
  fireEvent.click(screen.getByText("Break · 5 min"))
  act(() => vi.advanceTimersByTime(301000))
  app.unmount()
  render(view("/today"))
  fireEvent.click(screen.getByRole("button", { name: /00:00/ }))
  fireEvent.click(screen.getByText("Statistics"))
  expect(screen.getAllByText("25 min")).toHaveLength(2)
})

it("counts the active part of an interrupted session", () => {
  vi.useFakeTimers()
  render(view("/today"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.click(screen.getByText("Start focus"))
  act(() => vi.advanceTimersByTime(120000))
  fireEvent.click(screen.getByRole("button", { name: /23:00/ }))
  fireEvent.click(screen.getByText("Pause"))
  act(() => vi.advanceTimersByTime(60000))
  fireEvent.click(screen.getByText("Stop"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  fireEvent.click(screen.getByText("Statistics"))
  expect(screen.getAllByText("2 min")).toHaveLength(2)
  expect(screen.getByText("Interrupted").textContent).toContain("1")
})

it.each([true, false])("signals pause and manual stop, respects sound=%s", enabled => {
  vi.useFakeTimers()
  vi.stubGlobal("AudioContext", TestAudio)
  toneStart.mockClear()
  render(view("/today"))
  fireEvent.click(screen.getByRole("button", { name: "Pomodoro" }))
  if (!enabled) fireEvent.click(screen.getByRole("button", { name: "Timer sound" }))
  fireEvent.click(screen.getByText("Start focus"))
  fireEvent.click(screen.getByRole("button", { name: /25:00/ }))
  fireEvent.click(screen.getByText("Pause"))
  expect(toneStart).toHaveBeenCalledTimes(enabled ? 3 : 0)
  fireEvent.click(screen.getByText("Resume"))
  expect(toneStart).toHaveBeenCalledTimes(enabled ? 3 : 0)
  fireEvent.click(screen.getByText("Stop"))
  act(() => vi.advanceTimersByTime(1501000))
  expect(toneStart).toHaveBeenCalledTimes(enabled ? 5 : 0)
})
