import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { Pomodoro } from "./Pomodoro"
import type { Action, Snapshot } from "./timer"
import { breakMessage } from "./messages"

vi.mock("@/entities/note", () => ({ useNotes: () => ({ notes: [{ id: "n", title: "Write" }] }) }))
vi.mock("@/entities/task", () => ({ useTasks: () => ({ tasks: [{ id: "t", title: "Read" }] }) }))
vi.mock("@/entities/goal", () => ({ useGoals: () => ({ goals: [{ id: "g", title: "Learn" }] }) }))
vi.mock("@/entities/habit", () => ({ useHabits: () => ({ habits: [{ id: "h", title: "Walk" }] }) }))

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
  localStorage.clear()
  localStorage.setItem("mytracker-language", "en")
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView")
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
})
async function openLinks() {
  const field = screen.getAllByRole("combobox")[1]
  await act(async () => {
    fireEvent.keyDown(field, { key: "ArrowDown" })
  })
}
const view = (path: string, user = "one") => (
  <LanguageProvider>
    <Pomodoro key={user} userId={user} path={path} />
  </LanguageProvider>
)

const preset = {
  id: "classic",
  name: "classic",
  work: 25,
  break: 5,
  cycles: 4,
  autoBreak: true,
  autoWork: false,
  quotes: true,
}
const tone = vi.fn()
function setup(active = false) {
  const timer = {
    id: "a",
    section: "tasks" as const,
    itemId: "t",
    scenario: preset,
    cycle: 1,
    planned: 1500000,
    rest: false,
    remaining: 1500000,
    end: Date.now() + 1500000,
    waiting: false,
  }
  const state: Snapshot["state"] = {
    custom: [],
    selected: "classic",
    sound: true,
    timer: active ? timer : null,
  }
  let version = 0
  const commands: Action[] = []
  tone.mockClear()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running"
      currentTime = 0
      close = async () => {}
      createOscillator = () => ({ frequency: {}, connect: vi.fn(), start: tone, stop: vi.fn() })
      createGain = () => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      })
    },
  )
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.includes("/history?")) return Response.json([])
    if (init.body) {
      const c = JSON.parse(String(init.body)).command
      commands.push(c)
      version++
      if (c.type === "start") state.timer = timer
      if (c.type === "pause") state.timer = { ...timer, end: null }
      if (c.type === "resume") state.timer = timer
      if (c.type === "stop") state.timer = null
      if (c.type === "sound") state.sound = c.enabled
    }
    return Response.json({ state, version, presets: [preset], now: Date.now() })
  })
  return { state, commands }
}
async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name }))
  })
}
it.each([
  ["/today", "Write"],
  ["/tasks", "Read"],
  ["/goals", "Learn"],
  ["/habits", "Walk"],
])("allows linking from %s", async (path, title) => {
  setup()
  render(view(path))
  await click("Pomodoro")
  await openLinks()
  expect(await screen.findByRole("option", { name: title })).toBeTruthy()
})
it("syncs commands without browser writes and plays distinct cues", async () => {
  const { commands } = setup()
  const app = render(view("/tasks"))
  await click("Pomodoro")
  await openLinks()
  fireEvent.click(await screen.findByRole("option", { name: "Read" }))
  await click("Start focus")
  expect(commands[0]).toMatchObject({ section: "tasks", itemId: "t", scenario: "classic" })
  expect(tone).toHaveBeenCalledTimes(2)
  app.rerender(view("/calendar"))
  expect(screen.queryByRole("button")).toBeNull()
  app.rerender(view("/today"))
  await click(/Pomodoro ·/)
  expect(screen.getByText("Read")).toBeTruthy()
  await click("Pause")
  expect(tone).toHaveBeenCalledTimes(3)
  await click("Resume")
  expect(tone).toHaveBeenCalledTimes(4)
  await click("Stop")
  expect(tone).toHaveBeenCalledTimes(6)
  expect(localStorage.getItem("mytracker:pomodoro:one")).toBeNull()
})
it("restores a break after reload, tests sound and saves mute", async () => {
  const { state, commands } = setup(true)
  state.timer!.rest = true
  render(view("/habits"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  fireEvent.pointerDown(window)
  await click(/Pomodoro ·/)
  expect(screen.getByText(breakMessage("a", "en"))).toBeTruthy()
  await click("Test sound")
  expect(tone).toHaveBeenCalledTimes(3)
  await click("Timer sound")
  expect(commands[commands.length - 1]).toEqual({ type: "sound", enabled: false })
  expect(screen.queryByText("Test sound")).toBeNull()
})
it("reports playback failure and edits a custom scenario", async () => {
  const { commands } = setup()
  vi.stubGlobal("AudioContext", undefined)
  render(view("/today"))
  await click("Pomodoro")
  await click("Test sound")
  expect(screen.getByRole("alert")).toBeTruthy()
  await click("Create scenario")
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sprint" } })
  fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "10" } })
  expect(screen.getByText("Total 0 h 55 min")).toBeTruthy()
  await click("Save")
  expect(commands[commands.length - 1]).toMatchObject({
    type: "save",
    scenario: { work: 10, name: "Sprint" },
  })
})

it.each([true, false])("unlocks after reload and respects sound=%s at zero in Calendar", async enabled => {
  vi.useFakeTimers()
  const { state } = setup(true)
  state.sound = enabled
  state.timer!.end = Date.now() + 1500
  await act(async () => {
    render(view("/calendar"))
  })
  fireEvent.pointerDown(window)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000)
  })
  expect(tone).toHaveBeenCalledTimes(enabled ? 3 : 0)
})
it("refreshes on focus and shows synced statistics", async () => {
  const { state } = setup(true)
  render(view("/today"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  state.timer = null
  await act(async () => {
    fireEvent.focus(window)
  })
  await click("Pomodoro")
  await click("Statistics")
  expect(screen.getByText("Today")).toBeTruthy()
  await click("Week")
  await click("Month")
})

it("draws a continuous full ring and reserves settings for saved scenarios", async () => {
  const { state } = setup()
  state.custom = [{ ...preset, id: "mine", name: "Sprint" }]
  render(view("/today"))
  await click("Pomodoro")
  expect(
    screen.getByRole("dialog").querySelector("circle.stroke-primary")?.hasAttribute("stroke-dasharray"),
  ).toBe(false)
  const settings = screen.getByRole("button", { name: "Configure scenario" })
  expect(settings.hasAttribute("disabled")).toBe(true)
  fireEvent.keyDown(screen.getAllByRole("combobox")[0], { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "Sprint" }))
  await click("Configure scenario")
  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Sprint")
})

it("steps the duration and cycles within bounds without submitting", async () => {
  const { commands } = setup()
  render(view("/today"))
  await click("Pomodoro")
  await click("Create scenario")
  const [work, rest, cycles] = screen.getAllByRole("spinbutton") as HTMLInputElement[]
  await click("Increase · Focus, min")
  await click("Decrease · Break, min")
  expect([work.value, rest.value]).toEqual(["26", "4"])
  fireEvent.change(cycles, { target: { value: "11" } })
  await click("Increase · Cycles")
  expect(cycles.value).toBe("12")
  expect(screen.getByRole("button", { name: "Increase · Cycles" }).hasAttribute("disabled")).toBe(true)
  fireEvent.change(work, { target: { value: "1" } })
  expect(screen.getByRole("button", { name: "Decrease · Focus, min" }).hasAttribute("disabled")).toBe(true)
  expect(commands).toHaveLength(0)
})

it("resumes a muted break without playing a cue", async () => {
  const { state, commands } = setup(true)
  state.sound = false
  state.timer!.rest = true
  state.timer!.end = null
  await act(async () => {
    render(view("/today"))
  })
  await click(/Pomodoro ·/)
  await click("Resume")
  expect(commands).toEqual([{ type: "resume" }])
  expect(tone).not.toHaveBeenCalled()
})
